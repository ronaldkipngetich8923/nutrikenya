const express = require("express");
const multer = require("multer");
const bcrypt = require("bcryptjs");
const { randomUUID } = require("crypto");
const path = require("path");
const fs = require("fs");
const db = require("../db");
const { requireAdmin } = require("../lib/auth");
const { PRIVATE_DIR, COVERS_DIR } = require("../lib/paths");

const router = express.Router();

const TYPES = ["ebook", "challenge", "bundle", "meal_plan"];
const KNOWN_TAGS = ["keto", "pregnancy", "diabetes", "bodybuilding", "women", "professionals", "family", "budget"];

function parseProduct(row) {
  return { ...row, audience_tags: JSON.parse(row.audience_tags || "[]") };
}
function slugify(title) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// ---- Admin login (separate page from the customer login, same users table) ----
router.get("/login", (req, res) => {
  if (req.user && req.user.is_admin) return res.redirect("/admin");
  res.render("admin/login", { title: "Admin login", error: null, email: "" });
});

router.post("/login", (req, res) => {
  const { email, password } = req.body;
  const render = (error) => res.status(400).render("admin/login", { title: "Admin login", error, email: email || "" });
  if (!email || !password) return render("Email and password are required.");

  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || !user.is_admin || !bcrypt.compareSync(password, user.password_hash)) {
    return render("Incorrect email or password, or this account isn't an admin.");
  }
  req.session.userId = user.id;
  res.redirect("/admin");
});

router.post("/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/admin/login"));
});

// Everything below here requires an admin session.
router.use(requireAdmin);

// File uploads: cover image (single) and deliverable files (one or more,
// each with its own label). Stored on disk under UPLOADS_DIR (lib/paths.js)
// -- point UPLOADS_DIR at your Render persistent disk so these survive a
// redeploy.
const upload = multer({
  storage: multer.diskStorage({
    destination(req, file, cb) {
      cb(null, file.fieldname === "cover" ? COVERS_DIR : PRIVATE_DIR);
    },
    filename(req, file, cb) {
      cb(null, `${randomUUID()}${path.extname(file.originalname)}`);
    },
  }),
  limits: { fileSize: 200 * 1024 * 1024 }, // 200MB per file, plenty for ebooks/PDFs
});

router.get("/", (req, res) => {
  const products = db.prepare("SELECT * FROM products ORDER BY created_at DESC").all().map(parseProduct);
  res.render("admin/dashboard", { title: "Admin · Products", products });
});

router.get("/products/new", (req, res) => {
  const allProducts = db.prepare("SELECT id, title, product_type FROM products WHERE is_active = 1").all();
  res.render("admin/product-form", {
    title: "Admin · New product",
    product: null,
    files: [],
    bundleChildIds: [],
    allProducts,
    types: TYPES,
    knownTags: KNOWN_TAGS,
    error: null,
  });
});

router.post(
  "/products",
  upload.fields([{ name: "cover", maxCount: 1 }, { name: "files", maxCount: 10 }]),
  (req, res) => {
    const b = req.body;
    const allProducts = db.prepare("SELECT id, title, product_type FROM products WHERE is_active = 1").all();
    const render = (error) =>
      res.status(400).render("admin/product-form", {
        title: "Admin · New product",
        product: b,
        files: [],
        bundleChildIds: [].concat(b.bundle_children || []),
        allProducts,
        types: TYPES,
        knownTags: KNOWN_TAGS,
        error,
      });

    if (!b.title || !b.product_type || !b.price_kes) return render("Title, type and price are required.");
    if (!TYPES.includes(b.product_type)) return render("Invalid product type.");

    const id = randomUUID();
    const slug = slugify(b.slug || b.title);
    const existingSlug = db.prepare("SELECT id FROM products WHERE slug = ?").get(slug);
    if (existingSlug) return render(`Slug "${slug}" is already in use -- pick a different title/slug.`);

    const tags = [].concat(b.tags || []);
    const coverFile = req.files && req.files.cover && req.files.cover[0];
    const coverUrl = coverFile ? `/covers/${coverFile.filename}` : null;

    db.prepare(
      `INSERT INTO products (id, slug, product_type, title, description, price_kes, cover_image_url, audience_tags, duration_days, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(
      id,
      slug,
      b.product_type,
      b.title,
      b.description || "",
      Number(b.price_kes),
      coverUrl,
      JSON.stringify(tags),
      b.duration_days ? Number(b.duration_days) : null
    );

    const fileLabels = [].concat(b.file_labels || []);
    ((req.files && req.files.files) || []).forEach((f, i) => {
      db.prepare(
        "INSERT INTO product_files (id, product_id, file_path, file_label) VALUES (?, ?, ?, ?)"
      ).run(randomUUID(), id, f.filename, fileLabels[i] || f.originalname);
    });

    if (b.product_type === "bundle") {
      for (const childId of [].concat(b.bundle_children || [])) {
        db.prepare(
          "INSERT OR IGNORE INTO bundle_items (bundle_product_id, child_product_id) VALUES (?, ?)"
        ).run(id, childId);
      }
    }

    res.redirect("/admin");
  }
);

router.get("/products/:id/edit", (req, res) => {
  const product = db.prepare("SELECT * FROM products WHERE id = ?").get(req.params.id);
  if (!product) return res.status(404).render("404", { title: "Not found" });

  const files = db.prepare("SELECT * FROM product_files WHERE product_id = ?").all(product.id);
  const bundleChildIds = db
    .prepare("SELECT child_product_id FROM bundle_items WHERE bundle_product_id = ?")
    .all(product.id)
    .map((r) => r.child_product_id);
  const allProducts = db
    .prepare("SELECT id, title, product_type FROM products WHERE is_active = 1 AND id != ?")
    .all(product.id);

  res.render("admin/product-form", {
    title: `Admin · Edit ${product.title}`,
    product: parseProduct(product),
    files,
    bundleChildIds,
    allProducts,
    types: TYPES,
    knownTags: KNOWN_TAGS,
    error: null,
  });
});

router.post(
  "/products/:id",
  upload.fields([{ name: "cover", maxCount: 1 }, { name: "files", maxCount: 10 }]),
  (req, res) => {
    const existing = db.prepare("SELECT * FROM products WHERE id = ?").get(req.params.id);
    if (!existing) return res.status(404).render("404", { title: "Not found" });

    const b = req.body;
    if (!b.title || !b.product_type || !b.price_kes) {
      return res.status(400).send("Title, type and price are required.");
    }

    const tags = [].concat(b.tags || []);
    const coverFile = req.files && req.files.cover && req.files.cover[0];
    const coverUrl = coverFile ? `/covers/${coverFile.filename}` : existing.cover_image_url;

    db.prepare(
      `UPDATE products SET title = ?, description = ?, price_kes = ?, cover_image_url = ?,
         audience_tags = ?, duration_days = ?, is_active = ? WHERE id = ?`
    ).run(
      b.title,
      b.description || "",
      Number(b.price_kes),
      coverUrl,
      JSON.stringify(tags),
      b.duration_days ? Number(b.duration_days) : null,
      b.is_active ? 1 : 0,
      existing.id
    );

    const fileLabels = [].concat(b.file_labels || []);
    ((req.files && req.files.files) || []).forEach((f, i) => {
      db.prepare(
        "INSERT INTO product_files (id, product_id, file_path, file_label) VALUES (?, ?, ?, ?)"
      ).run(randomUUID(), existing.id, f.filename, fileLabels[i] || f.originalname);
    });

    if (existing.product_type === "bundle") {
      db.prepare("DELETE FROM bundle_items WHERE bundle_product_id = ?").run(existing.id);
      for (const childId of [].concat(b.bundle_children || [])) {
        db.prepare(
          "INSERT OR IGNORE INTO bundle_items (bundle_product_id, child_product_id) VALUES (?, ?)"
        ).run(existing.id, childId);
      }
    }

    res.redirect("/admin");
  }
);

router.post("/products/:id/delete", (req, res) => {
  // Soft-delete only: past orders still reference this product_id, so we
  // just hide it from the storefront rather than removing the row.
  db.prepare("UPDATE products SET is_active = 0 WHERE id = ?").run(req.params.id);
  res.redirect("/admin");
});

router.post("/products/:productId/files/:fileId/delete", (req, res) => {
  const file = db
    .prepare("SELECT * FROM product_files WHERE id = ? AND product_id = ?")
    .get(req.params.fileId, req.params.productId);
  if (file) {
    db.prepare("DELETE FROM product_files WHERE id = ?").run(file.id);
    fs.unlink(path.join(PRIVATE_DIR, file.file_path), () => {}); // best-effort; ignore if missing
  }
  res.redirect(`/admin/products/${req.params.productId}/edit`);
});

module.exports = router;
