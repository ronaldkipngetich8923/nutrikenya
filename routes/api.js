const express = require("express");
const { randomUUID } = require("crypto");
const db = require("../db");
const {
  initializeTransaction,
  chargeMobileMoney,
  verifyTransaction,
  verifyWebhookSignature,
  MOBILE_PROVIDERS,
} = require("../lib/paystack");
const { saveSubscription } = require("../lib/webpush");
const { confirmReference } = require("../lib/orderFulfillment");

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Accepts 07xxxxxxxx / 01xxxxxxxx / 2547xxxxxxxx / +2547xxxxxxxx and normalizes
// to the 2547xxxxxxxx (no "+") form Paystack's mobile_money.phone expects.
function normalizeKenyanPhone(raw) {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  if (/^0[17]\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^254[17]\d{8}$/.test(digits)) return digits;
  return null;
}

function createPendingOrder({ productId, email, userId }) {
  const product = db.prepare("SELECT * FROM products WHERE id = ? AND is_active = 1").get(productId);
  if (!product) return { error: "Product not found", status: 404 };

  const reference = `nk_${randomUUID()}`;
  const orderId = randomUUID();

  db.prepare(
    `INSERT INTO orders (id, user_id, buyer_email, total_kes, payment_status, paystack_reference)
     VALUES (?, ?, ?, ?, 'pending', ?)`
  ).run(orderId, userId, email, product.price_kes, reference);

  db.prepare(
    `INSERT INTO order_items (id, order_id, product_id, unit_price_kes) VALUES (?, ?, ?, ?)`
  ).run(randomUUID(), orderId, product.id, product.price_kes);

  return { product, orderId, reference };
}

// Simple abuse guard: an STK push rings the customer's phone, so cap how many
// a single email can trigger in a short window.
function tooManyRecentAttempts(email) {
  const { n } = db
    .prepare(
      `SELECT COUNT(*) n FROM orders
       WHERE buyer_email = ? AND created_at > datetime('now', '-10 minutes')`
    )
    .get(email);
  return n >= 8;
}

// ---- Checkout: card (and the full-page Paystack fallback) ----
router.post("/checkout", express.json(), (req, res) => {
  const { productId, email, method } = req.body;
  if (!productId || !email) {
    return res.status(400).json({ error: "productId and email are required" });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  if (tooManyRecentAttempts(email)) {
    return res.status(429).json({ error: "Too many attempts. Please wait a few minutes and try again." });
  }

  const userId = req.user ? req.user.id : null;
  const created = createPendingOrder({ productId, email, userId });
  if (created.error) return res.status(created.status).json({ error: created.error });
  const { product, orderId, reference } = created;

  initializeTransaction({
    email,
    amountKes: product.price_kes,
    reference,
    callbackUrl: `${process.env.SITE_URL}/checkout/success?reference=${reference}`,
    metadata: { order_id: orderId, product_id: product.id },
    ...(method === "card" && { channels: ["card"] }),
  })
    .then((tx) =>
      res.json({ reference, accessCode: tx.data.access_code, url: tx.data.authorization_url })
    )
    .catch((err) => {
      console.error(err);
      res.status(500).json({ error: "Could not start payment" });
    });
});

// ---- Checkout: M-Pesa / Airtel Money STK push, straight from our own page ----
router.post("/checkout/charge", express.json(), async (req, res) => {
  const { productId, email, method, phone } = req.body;
  if (!productId || !email || !Object.hasOwn(MOBILE_PROVIDERS, method || "")) {
    return res.status(400).json({ error: "productId, email and a valid method are required" });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ error: "Please enter a valid email address." });
  }
  const normalizedPhone = normalizeKenyanPhone(phone);
  if (!normalizedPhone) {
    return res
      .status(400)
      .json({ error: `Please enter a valid ${method === "airtel" ? "Airtel" : "Safaricom"} number, like 07XX XXX XXX.` });
  }
  if (tooManyRecentAttempts(email)) {
    return res.status(429).json({ error: "Too many attempts. Please wait a few minutes, or pay by card instead." });
  }

  const userId = req.user ? req.user.id : null;
  const created = createPendingOrder({ productId, email, userId });
  if (created.error) return res.status(created.status).json({ error: created.error });
  const { product, orderId, reference } = created;

  try {
    await chargeMobileMoney({
      email,
      amountKes: product.price_kes,
      reference,
      method,
      phone: normalizedPhone,
      metadata: { order_id: orderId, product_id: product.id },
    });
    res.json({ reference });
  } catch (err) {
    console.error(`Payment by ${method}:`, err.message);
    if (err.refused) {
      res.status(502).json({ error: "This payment didn't start, and you have not been charged. Check the number, or try card instead." });
    } else {
      res.status(502).json({
        error: "We couldn't reach the payment service. If your phone asks for your PIN, you can go ahead -- your access opens by itself.",
      });
    }
  }
});

// ---- Checkout: poll while the customer enters their PIN ----
router.get("/checkout/status", async (req, res) => {
  const reference = String(req.query.reference || "");
  const state = await confirmReference(reference, { verifyTransaction });
  res.set("Cache-Control", "no-store").json({ state });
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

  // confirmReference re-verifies with Paystack itself rather than trusting
  // the webhook body, and is a no-op if this order was already finalized by
  // the /checkout/status poll or the customer landing on the success page.
  const state = await confirmReference(event.data.reference, { verifyTransaction });
  if (state === "unknown") return res.status(404).json({ error: "Order not found" });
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
