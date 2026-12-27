const { randomUUID } = require("crypto");
const db = require("../db");
const { sendDeliveryEmail } = require("./email");
const { notifyOrderReady } = require("./webpush");

// Creates a fresh, non-expired delivery row + download token for every file
// in a paid order (resolving a bundle's child products too), and emails
// them. Used both by the Paystack webhook (first delivery) and by the
// customer account page's "resend" action (later re-delivery).
async function deliverOrder(order) {
  const items = db
    .prepare(
      `SELECT oi.*, p.title as product_title, p.product_type FROM order_items oi
       JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?`
    )
    .all(order.id);

  const whatsappNumber = process.env.WHATSAPP_NUMBER;
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  for (const item of items) {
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

  await notifyOrderReady(order.id, "Your NutriKenya download is ready -- check your email.");
}

module.exports = { deliverOrder };
