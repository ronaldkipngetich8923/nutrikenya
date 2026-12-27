const crypto = require("crypto");
const fetch = require("node-fetch");

const PAYSTACK_BASE = "https://api.paystack.co";

function authHeaders() {
  return {
    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
    "Content-Type": "application/json",
  };
}

// Kenya checkout supports M-PESA + Airtel Money via "mobile_money", plus cards.
// See https://paystack.com/docs/v2/ke/payments
async function initializeTransaction({ email, amountKes, reference, callbackUrl, metadata }) {
  const res = await fetch(`${PAYSTACK_BASE}/transaction/initialize`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      email,
      amount: Math.round(amountKes * 100),
      currency: "KES",
      reference,
      callback_url: callbackUrl,
      channels: ["mobile_money", "card"],
      metadata: metadata || {},
    }),
  });
  if (!res.ok) throw new Error(`Paystack initialize failed: ${res.status} ${await res.text()}`);
  return res.json();
}

async function verifyTransaction(reference) {
  const res = await fetch(`${PAYSTACK_BASE}/transaction/verify/${reference}`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`Paystack verify failed: ${res.status} ${await res.text()}`);
  return res.json();
}

function verifyWebhookSignature(rawBody, signature) {
  if (!signature) return false;
  const hash = crypto
    .createHmac("sha512", process.env.PAYSTACK_SECRET_KEY)
    .update(rawBody)
    .digest("hex");
  return hash === signature;
}

module.exports = { initializeTransaction, verifyTransaction, verifyWebhookSignature };
