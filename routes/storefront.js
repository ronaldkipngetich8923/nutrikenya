const express = require("express");
const db = require("../db");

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

  res.render("home", {
    title: "NutriKenya — Meal Plans, Challenges & eBooks",
    products,
    types: TYPES,
    tags: TAGS,
    activeType: type || "",
    activeTag: tag || "",
  });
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

router.get("/checkout/success", (req, res) => {
  res.render("checkout-success", {
    title: "Payment received",
    reference: req.query.reference || "",
  });
});

module.exports = router;
