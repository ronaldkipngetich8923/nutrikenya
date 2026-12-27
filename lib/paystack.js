const crypto = require("crypto");
const fetch = require("node-fetch");

const PAYSTACK_BASE = "https://api.paystack.co";

// Paystack's own names for Kenyan mobile money providers.
const MOBILE_PROVIDERS = { mpesa: "mpesa", airtel: "atl" };

function authHeaders() {
  return {
    Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
    "Content-Type": "application/json",
  };
}

// Kenya checkout supports M-PESA + Airtel Money via "mobile_money", plus cards.
// See https://paystack.com/docs/v2/ke/payments
async function initializeTransaction({ email, amountKes, reference, callbackUrl, metadata, channels }) {
  const res = await fetch(`${PAYSTACK_BASE}/transaction/initialize`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      email,
      amount: Math.round(amountKes * 100),
      currency: "KES",
      reference,
      callback_url: callbackUrl,
      channels: channels || ["mobile_money", "card"],
      metadata: metadata || {},
    }),
  });
  if (!res.ok) throw new Error(`Paystack initialize failed: ${res.status} ${await res.text()}`);
  return res.json();
}

// Charges M-Pesa or Airtel Money directly from our own page: Paystack sends
// a PIN prompt straight to the customer's phone (no redirect, no popup).
// The frontend then polls /checkout/status until it resolves.
async function chargeMobileMoney({ email, amountKes, reference, method, phone, metadata }) {
  const provider = MOBILE_PROVIDERS[method];
  if (!provider) throw new Error(`Unknown mobile money method: ${method}`);

  const res = await fetch(`${PAYSTACK_BASE}/charge`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({
      email,
      amount: Math.round(amountKes * 100),
      currency: "KES",
      reference,
      mobile_money: { phone: `+${phone}`, provider },
      metadata: metadata || {},
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.status) {
    const err = new Error(`Paystack charge failed: ${res.status} ${json.message || ""}`);
    err.refused = res.status < 500; // Paystack answered "no" -- nothing was charged
    throw err;
  }
  if (json.data.status === "failed") {
    const err = new Error(json.data.message || json.data.gateway_response || "Charge failed");
    err.refused = true;
    throw err;
  }
  return json.data;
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

module.exports = {
  initializeTransaction,
  chargeMobileMoney,
  verifyTransaction,
  verifyWebhookSignature,
  MOBILE_PROVIDERS,
};
