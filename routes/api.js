const express = require("express");
const { randomUUID } = require("crypto");
const db = require("../db");
const { initializeTransaction, verifyTransaction, verifyWebhookSignature } = require("../lib/paystack");
const { sendDeliveryEmail } = require("../lib/email");
const { notifyAdmin } = require("../lib/telegram");
const { saveSubscription, notifyOrderReady } = require("../lib/webpush");

const router = express.Router();

// ---- Checkout ----
router.post("/checkout", express.json(), (req, res) => {
  const { productId, email } = req.body;
  if (!productId || !email) {
    return res.status(400).json({ error: "productId and email are required" });
  }

  const product = db
    .prepare("SELECT * FROM products WHERE id = ? AND is_active = 1")
    .get(productId);
  if (!product) return res.status(404).json({ error: "Product not found" });

  const reference = `nk_${randomUUID()}`;
  const orderId = randomUUID();

  db.prepare(
    `INSERT INTO orders (id, buyer_email, total_kes, payment_status, paystack_reference)
     VALUES (?, ?, ?, 'pending', ?)`
  ).run(orderId, email, product.price_kes, reference);

  db.prepare(
    `INSERT INTO order_items (id, order_id, product_id, unit_price_kes) VALUES (?, ?, ?, ?)`
  ).run(randomUUID(), orderId, product.id, product.price_kes);

  initializeTransaction({
    email,
    amountKes: product.price_kes,
    reference,
    callbackUrl: `${process.env.SITE_URL}/checkout/success?reference=${reference}`,
    metadata: { order_id: orderId, product_id: product.id },
  })
    .then((tx) => res.json({ authorization_url: tx.data.authorization_url }))
    .catch((err) => {
      console.error(err);
      res.status(500).json({ error: "Could not start payment" });
    });
});

// ---- Paystack webhook ----
// Needs the RAW body for signature verification, so this route uses its own
// express.raw() middleware instead of the app-wide json() parser.
router.post("/paystack/webhook", express.raw({ type: "*/*" }), async (req, res) => {
  const rawBody = req.body.toString("utf8");
  const signature = req.headers["x-paystack-signature"];

  if (!verifyWebhookSignature(rawBody, signature)) {
    return res.status(401).json({ error: "Invalid signature" });
  }

  const event = JSON.parse(rawBody);
  if (event.event !== "charge.success") return res.json({ received: true });

  const reference = event.data.reference;

  let verified;
  try {
    verified = await verifyTransaction(reference);
  } catch (err) {
    console.error(err);
    return res.status(502).json({ error: "Could not verify with Paystack" });
  }
  if (verified.data.status !== "success") {
    return res.status(400).json({ error: "Transaction not successful" });
  }

  const order = db.prepare("SELECT * FROM orders WHERE paystack_reference = ?").get(reference);
  if (!order) return res.status(404).json({ error: "Order not found" });
  if (order.payment_status === "paid") return res.json({ received: true }); // idempotent on webhook retries

  db.prepare("UPDATE orders SET payment_status = 'paid', payment_method = ? WHERE id = ?").run(
    verified.data.channel,
    order.id
  );

  const items = db
    .prepare(
      `SELECT oi.*, p.title as product_title, p.product_type FROM order_items oi
       JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?`
    )
    .all(order.id);

  const whatsappNumber = process.env.WHATSAPP_NUMBER;
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  for (const item of items) {
    // Resolve every file to deliver: the product's own files, plus -- for a
    // bundle -- every child product's files too.
    const productIds = [item.product_id];
    if (item.product_type === "bundle") {
      const children = db
        .prepare("SELECT child_product_id FROM bundle_items WHERE bundle_product_id = ?")
        .all(item.product_id);
      productIds.push(...children.map((c) => c.child_product_id));
    }

    const placeholders = productIds.map(() => "?").join(",");
    const files = db
      .prepare(`SELECT * FROM product_files WHERE product_id IN (${placeholders})`)
      .all(...productIds);

    const deliveryFiles = [];
    for (const file of files) {
      const token = randomUUID();
      db.prepare(
        `INSERT INTO deliveries (id, order_item_id, file_path, file_label, download_token, sent_at, expires_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'), ?)`
      ).run(randomUUID(), item.id, file.file_path, file.file_label, token, expiresAt);

      deliveryFiles.push({ label: file.file_label, url: `${process.env.SITE_URL}/download/${token}` });
    }

    await sendDeliveryEmail({
      toEmail: order.buyer_email,
      orderTitle: item.product_title,
      files: deliveryFiles,
      whatsappNumber,
    });
  }

  await notifyOrderReady(order.id, "Your NutriKenya download is ready — check your email.");
  await notifyAdmin(
    `*New order paid*\n${order.buyer_email}\nKES ${order.total_kes}\nChannel: ${verified.data.channel}\nRef: ${reference}`
  );

  res.json({ received: true });
});

// ---- Web Push subscription ----
router.post("/push/subscribe", express.json(), (req, res) => {
  const { orderId, subscription } = req.body;
  if (!orderId || !subscription) return res.status(400).json({ error: "orderId and subscription required" });
  saveSubscription(orderId, subscription);
  res.json({ ok: true });
});

module.exports = router;
