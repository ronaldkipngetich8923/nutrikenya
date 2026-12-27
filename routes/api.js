const express = require("express");
const { randomUUID } = require("crypto");
const db = require("../db");
const { initializeTransaction, verifyTransaction, verifyWebhookSignature } = require("../lib/paystack");
const { notifyAdmin } = require("../lib/telegram");
const { saveSubscription } = require("../lib/webpush");
const { deliverOrder } = require("../lib/delivery");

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
  // Attaches the order to the signed-in buyer, if any, so it shows up on
  // their /account page later -- but checkout still works signed-out.
  const userId = req.user ? req.user.id : null;

  db.prepare(
    `INSERT INTO orders (id, user_id, buyer_email, total_kes, payment_status, paystack_reference)
     VALUES (?, ?, ?, ?, 'pending', ?)`
  ).run(orderId, userId, email, product.price_kes, reference);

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

  await deliverOrder(order);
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
