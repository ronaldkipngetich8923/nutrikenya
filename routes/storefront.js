const express = require("express");
const db = require("../db");
const { verifyTransaction } = require("../lib/paystack");
const { confirmReference } = require("../lib/orderFulfillment");

const router = express.Router();

const TYPES = ["meal_plan", "challenge", "bundle", "ebook"];
const TAGS = ["keto", "pregnancy", "diabetes", "bodybuilding", "women", "professionals", "family", "budget"];
const CONDITION_TAGS = new Set(["pregnancy", "diabetes"]);

function parseProduct(row) {
  return { ...row, audience_tags: JSON.parse(row.audience_tags || "[]") };
}

router.get("/", (req, res) => {
  const { type, tag } = req.query;
  let sql = "SELECT * FROM products WHERE is_active = 1";
  const params = [];
  if (type) {
    sql += " AND product_type = ?";
    params.push(type);
  }
  if (tag) {
    sql += " AND audience_tags LIKE ?"; // JSON array stored as text -- simple contains check
    params.push(`%"${tag}"%`);
  }
  sql += " ORDER BY created_at DESC";

  const products = db.prepare(sql).all(...params).map(parseProduct);
  const heroProductRow = db
    .prepare("SELECT * FROM products WHERE slug = '90-day-kenya-body-reset' AND is_active = 1")
    .get();

  res.render("home", {
    title: "NutriKenya — Meal Plans, Challenges & eBooks",
    products,
    types: TYPES,
    tags: TAGS,
    activeType: type || "",
    activeTag: tag || "",
    heroProduct: heroProductRow ? parseProduct(heroProductRow) : null,
  });
});

router.get("/about", (req, res) => {
  res.render("about", { title: "About — NutriKenya" });
});

router.get("/contact", (req, res) => {
  res.render("contact", { title: "Contact — NutriKenya" });
});

router.get("/products/:slug", (req, res) => {
  const row = db
    .prepare("SELECT * FROM products WHERE slug = ? AND is_active = 1")
    .get(req.params.slug);
  if (!row) return res.status(404).render("404", { title: "Not found" });

  const product = parseProduct(row);
  let bundleChildren = [];
  let individualTotal = 0;

  if (product.product_type === "bundle") {
    bundleChildren = db
      .prepare(
        `SELECT p.* FROM bundle_items bi JOIN products p ON p.id = bi.child_product_id
         WHERE bi.bundle_product_id = ?`
      )
      .all(product.id)
      .map(parseProduct);
    individualTotal = bundleChildren.reduce((sum, c) => sum + c.price_kes, 0);
  }

  const showsMedicalDisclaimer = product.audience_tags.some((t) => CONDITION_TAGS.has(t));

  res.render("product", {
    title: product.title,
    product,
    bundleChildren,
    savings: individualTotal - product.price_kes,
    showsMedicalDisclaimer,
  });
});

router.get("/checkout/success", async (req, res) => {
  const reference = req.query.reference || "";
  // The webhook usually wins the race, but double-check here too so this
  // page is trustworthy even if the webhook is delayed or hasn't arrived --
  // confirmReference is idempotent either way.
  let state = "unknown";
  if (reference) {
    try {
      state = await confirmReference(reference, { verifyTransaction });
    } catch (err) {
      console.error("checkout/success confirm:", err.message);
    }
  }

  // Show the download links directly on this page -- don't make the
  // customer depend on an email that may never arrive (e.g. no email
  // provider configured).
  let downloads = [];
  if (state === "paid" && reference) {
    const order = db.prepare("SELECT * FROM orders WHERE paystack_reference = ?").get(reference);
    if (order) {
      downloads = db
        .prepare(
          `SELECT d.* FROM deliveries d
           JOIN order_items oi ON oi.id = d.order_item_id
           WHERE oi.order_id = ? AND d.expires_at > datetime('now')
           ORDER BY d.sent_at DESC`
        )
        .all(order.id);
      const seen = new Set();
      downloads = downloads.filter((d) => {
        if (seen.has(d.file_label)) return false;
        seen.add(d.file_label);
        return true;
      });
    }
  }

  res.render("checkout-success", {
    title: "Payment received",
    reference,
    pending: state !== "paid",
    downloads,
  });
});

module.exports = router;
