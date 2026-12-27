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

  res.render("account", { title: "Your account", orders, resent: req.query.resent === "1" });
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
