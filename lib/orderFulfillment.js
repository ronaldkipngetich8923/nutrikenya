// Marking an order paid and delivering it has to be safe to call more than
// once: the Paystack webhook, the /checkout/status poll, and the customer
// landing on /checkout/success can all race to be the one that confirms a
// given payment. This is the single place that does it, so it only ever
// happens once per order no matter which caller gets there first.
const db = require("../db");
const { deliverOrder } = require("./delivery");
const { notifyAdmin } = require("./telegram");

async function finalizeOrderPaid(order, channel) {
  if (order.payment_status === "paid") return false; // already done elsewhere
  db.prepare("UPDATE orders SET payment_status = 'paid', payment_method = ? WHERE id = ?").run(
    channel,
    order.id
  );
  await deliverOrder(order);
  await notifyAdmin(
    `*New order paid*\n${order.buyer_email}\nKES ${order.total_kes}\nChannel: ${channel}\nRef: ${order.paystack_reference}`
  );
  return true;
}

function markOrderFailed(order) {
  db.prepare(
    "UPDATE orders SET payment_status = 'failed' WHERE id = ? AND payment_status = 'pending'"
  ).run(order.id);
}

// Asks Paystack whether a reference was really paid, and finalizes it if so.
// Safe to call repeatedly -- an already-settled order is a no-op either way.
// Returns 'paid' | 'failed' | 'open' | 'unknown'.
async function confirmReference(reference, { verifyTransaction }) {
  const order = db.prepare("SELECT * FROM orders WHERE paystack_reference = ?").get(reference);
  if (!order) return "unknown";
  if (order.payment_status === "paid") return "paid";
  if (order.payment_status === "failed") return "failed";

  let verified;
  try {
    verified = await verifyTransaction(reference);
  } catch (err) {
    console.error("Paystack verify:", err.message);
    return "open"; // ask again later -- don't fail the order on a network hiccup
  }

  if (verified.data.status === "failed") {
    markOrderFailed(order);
    return "failed";
  }
  if (verified.data.status !== "success") return "open";

  // Belt-and-braces: make sure what was actually paid matches what we expect
  // before unlocking anything.
  if (verified.data.currency !== "KES" || Number(verified.data.amount) !== order.total_kes * 100) {
    console.error(
      `Paystack: ${reference} paid ${verified.data.currency} ${verified.data.amount}, expected KES ${
        order.total_kes * 100
      }. Not unlocked.`
    );
    return "open";
  }

  await finalizeOrderPaid(order, verified.data.channel);
  return "paid";
}

module.exports = { finalizeOrderPaid, markOrderFailed, confirmReference };
