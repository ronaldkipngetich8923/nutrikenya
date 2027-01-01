const express = require("express");
const { randomUUID } = require("crypto");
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

// Real customer testimonials only -- never fabricated. Returns null when
// there's nothing published yet, so callers can simply skip rendering the
// rating/testimonial UI rather than showing an invented number.
function ratingSummary(rows) {
  if (rows.length === 0) return null;
  const average = rows.reduce((sum, r) => sum + r.rating, 0) / rows.length;
  return { average: Math.round(average * 10) / 10, count: rows.length };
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

  const testimonials = db
    .prepare("SELECT * FROM testimonials WHERE is_published = 1 AND product_id IS NULL ORDER BY created_at DESC LIMIT 6")
    .all();
  // Site-wide rating badge draws on every published testimonial (general
  // and product-specific), not just the homepage ones -- a real customer's
  // 5-star review of one product still speaks to the site as a whole.
  const allRatings = db.prepare("SELECT rating FROM testimonials WHERE is_published = 1").all();

  res.render("home", {
    title: "NutriKenya — Meal Plans, Challenges & eBooks",
    products,
    types: TYPES,
    tags: TAGS,
    activeType: type || "",
    activeTag: tag || "",
    heroProduct: heroProductRow ? parseProduct(heroProductRow) : null,
    testimonials,
    overallRating: ratingSummary(allRatings),
  });
});

router.get("/about", (req, res) => {
  res.render("about", { title: "About — NutriKenya" });
});

router.get("/contact", (req, res) => {
  res.render("contact", { title: "Contact — NutriKenya" });
});

router.get("/privacy-policy", (req, res) => {
  res.render("privacy-policy", { title: "Privacy Policy — NutriKenya" });
});

router.get("/terms", (req, res) => {
  res.render("terms", { title: "Terms — NutriKenya" });
});

// Footer newsletter signup -- stores the subscriber and bounces back to
// wherever the form was submitted from, with a flag the footer uses to
// show a confirmation instead of silently doing nothing.
router.post("/subscribe", (req, res) => {
  const email = (req.body.email || "").trim().toLowerCase();
  const firstName = (req.body.first_name || "").trim();
  const back = req.get("referer") || "/";
  const redirectTo = (flag) => {
    const sep = back.includes("?") ? "&" : "?";
    res.redirect(`${back.split("#")[0]}${sep}subscribed=${flag}`);
  };

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return redirectTo("invalid");
  }

  try {
    db.prepare("INSERT INTO subscribers (id, first_name, email) VALUES (?, ?, ?)").run(
      randomUUID(),
      firstName || null,
      email
    );
  } catch (err) {
    // UNIQUE constraint -- already subscribed is still a success from the
    // visitor's point of view, anything else we log and still redirect.
    if (!/UNIQUE/i.test(err.message)) console.error("subscribe:", err.message);
  }

  redirectTo("1");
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

  const productTestimonials = db
    .prepare("SELECT * FROM testimonials WHERE is_published = 1 AND product_id = ? ORDER BY rating DESC, created_at DESC")
    .all(product.id);

  res.render("product", {
    title: product.title,
    product,
    bundleChildren,
    savings: individualTotal - product.price_kes,
    showsMedicalDisclaimer,
    productRating: ratingSummary(productTestimonials),
    // The single best review, shown as a quote directly above the buy
    // button -- only when a real one exists for this product.
    featuredTestimonial: productTestimonials[0] || null,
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
  let orderId = null;
  if (reference) {
    const order = db.prepare("SELECT * FROM orders WHERE paystack_reference = ?").get(reference);
    if (order) {
      orderId = order.id;
      if (state === "paid") {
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
  }

  res.render("checkout-success", {
    title: "Payment received",
    reference,
    pending: state !== "paid",
    downloads,
    // Lets the page offer a "notify me when it's ready" push opt-in while
    // payment is still confirming or the download is still being prepared --
    // only worth rendering that control when both an order and the
    // server's VAPID public key exist.
    orderId,
    webpushPublicKey: process.env.WEBPUSH_PUBLIC_KEY || null,
  });
});

module.exports = router;
