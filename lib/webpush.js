const webpush = require("web-push");
const db = require("../db");

let configured = false;
function ensureConfigured() {
  if (configured) return true;
  const { WEBPUSH_PUBLIC_KEY, WEBPUSH_PRIVATE_KEY, WEBPUSH_CONTACT_EMAIL } = process.env;
  if (!WEBPUSH_PUBLIC_KEY || !WEBPUSH_PRIVATE_KEY) return false; // optional, like PitchIQ's SMS
  webpush.setVapidDetails(WEBPUSH_CONTACT_EMAIL, WEBPUSH_PUBLIC_KEY, WEBPUSH_PRIVATE_KEY);
  configured = true;
  return true;
}

function saveSubscription(orderId, subscription) {
  const { randomUUID } = require("crypto");
  db.prepare(
    `INSERT INTO push_subscriptions (id, order_id, endpoint, keys_json) VALUES (?, ?, ?, ?)`
  ).run(randomUUID(), orderId, subscription.endpoint, JSON.stringify(subscription.keys));
}

// Notifies every subscription registered against this order that the
// download is ready -- mirrors PitchIQ's "tips are ready" web push.
async function notifyOrderReady(orderId, message) {
  if (!ensureConfigured()) return;
  const subs = db.prepare(`SELECT * FROM push_subscriptions WHERE order_id = ?`).all(orderId);
  for (const sub of subs) {
    const subscription = { endpoint: sub.endpoint, keys: JSON.parse(sub.keys_json) };
    try {
      await webpush.sendNotification(
        subscription,
        JSON.stringify({ title: "NutriKenya", body: message })
      );
    } catch (err) {
      console.error("Web push failed:", err.message);
    }
  }
}

module.exports = { saveSubscription, notifyOrderReady, ensureConfigured };
