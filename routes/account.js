const express = require("express");
const db = require("../db");
const { requireAuth } = require("../lib/auth");
const { deliverOrder } = require("../lib/delivery");

const router = express.Router();

router.get("/", requireAuth, (req, res) => {
  const orders = db
    .prepare(
      `SELECT o.*, (SELECT GROUP_CONCAT(p.title, ', ') FROM order_items oi
          JOIN products p ON p.id = oi.product_id WHERE oi.order_id = o.id) AS items_label
       FROM orders o WHERE o.user_id = ? ORDER BY o.created_at DESC`
    )
    .all(req.user.id);

  // Pull any already-issued, still-valid download links directly from the
  // deliveries table, so a customer can download their file right here even
  // if the confirmation email never arrived (e.g. email isn't configured).
  const downloadsByOrder = {};
  if (orders.length > 0) {
    const placeholders = orders.map(() => "?").join(",");
    const rows = db
      .prepare(
        `SELECT d.*, oi.order_id FROM deliveries d
         JOIN order_items oi ON oi.id = d.order_item_id
         WHERE oi.order_id IN (${placeholders}) AND d.expires_at > datetime('now')
         ORDER BY d.sent_at DESC`
      )
      .all(...orders.map((o) => o.id));
    const seenLabelsByOrder = {};
    for (const row of rows) {
      if (!downloadsByOrder[row.order_id]) {
        downloadsByOrder[row.order_id] = [];
        seenLabelsByOrder[row.order_id] = new Set();
      }
      // Rows are newest-first; keep only the freshest (still-valid) token per file label.
      if (seenLabelsByOrder[row.order_id].has(row.file_label)) continue;
      seenLabelsByOrder[row.order_id].add(row.file_label);
      downloadsByOrder[row.order_id].push(row);
    }
  }

  res.render("account", {
    title: "Your account",
    orders,
    downloadsByOrder,
    resent: req.query.resent === "1",
  });
});

router.post("/orders/:orderId/resend", requireAuth, async (req, res) => {
  const order = db
    .prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?")
    .get(req.params.orderId, req.user.id);
  if (!order) return res.status(404).render("404", { title: "Not found" });
  if (order.payment_status !== "paid") {
    return res.status(400).render("404", { title: "Not found" }); // nothing to resend yet
  }

  await deliverOrder(order);
  res.redirect("/account?resent=1");
});

module.exports = router;
