const express = require("express");
const db = require("../db");
const { resolvePrivateFile } = require("../lib/downloads");

const router = express.Router();

// Lets a buyer re-request a download using the token from their confirmation
// email -- covers "resend my file" for single products and every file in a
// bundle, without needing to re-send the whole order.
router.get("/:token", (req, res) => {
  const delivery = db
    .prepare("SELECT * FROM deliveries WHERE download_token = ?")
    .get(req.params.token);
  if (!delivery) return res.status(404).render("download-error", { title: "Link not found", message: "Invalid or expired link." });
  if (new Date(delivery.expires_at) < new Date()) {
    return res.status(410).render("download-error", { title: "Link expired", message: "This download link has expired. Message us on WhatsApp for a resend." });
  }

  try {
    const filePath = resolvePrivateFile(delivery.file_path);
    res.download(filePath, delivery.file_label);
  } catch (err) {
    res.status(400).render("download-error", { title: "Invalid link", message: "This link isn't valid." });
  }
});

module.exports = router;
