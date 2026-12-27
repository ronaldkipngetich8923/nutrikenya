// Sample catalogue covering all four product types, including a working
// bundle. file_path values are placeholders -- drop real PDFs into
// uploads/private/ with matching names, or update the paths.
const { randomUUID } = require("crypto");
const db = require("./index");

function upsertProduct(p) {
  const existing = db.prepare("SELECT id FROM products WHERE slug = ?").get(p.slug);
  if (existing) return existing.id;

  const id = randomUUID();
  db.prepare(
    `INSERT INTO products (id, slug, product_type, title, description, price_kes, cover_image_url, audience_tags, duration_days)
     VALUES (@id, @slug, @product_type, @title, @description, @price_kes, @cover_image_url, @audience_tags, @duration_days)`
  ).run({ id, ...p, audience_tags: JSON.stringify(p.audience_tags || []) });
  return id;
}

function addFile(productId, filePath, label) {
  db.prepare(
    `INSERT INTO product_files (id, product_id, file_path, file_label) VALUES (?, ?, ?, ?)`
  ).run(randomUUID(), productId, filePath, label);
}

const ebookId = upsertProduct({
  slug: "20-kenyan-protein-meals",
  product_type: "ebook",
  title: "20 Kenyan Protein Meals for Healthy Living",
  description: "High-protein Kenyan recipes for everyday meals.",
  price_kes: 499,
  cover_image_url: "/img/covers/20-kenyan-protein-meals.jpg",
  audience_tags: ["budget"],
  duration_days: null,
});
addFile(ebookId, "20-kenyan-protein-meals.pdf", "20 Kenyan Protein Meals (PDF)");

const flatTummyId = upsertProduct({
  slug: "21-day-flat-tummy",
  product_type: "challenge",
  title: "21-Day Flat Tummy Challenge",
  description: "A 21-day structured plan to reduce bloating and tone up.",
  price_kes: 999,
  cover_image_url: "/img/covers/21-day-flat-tummy.jpg",
  audience_tags: ["women"],
  duration_days: 21,
});
addFile(flatTummyId, "21-day-flat-tummy.pdf", "21-Day Flat Tummy Challenge (PDF)");

upsertProduct({
  slug: "90-day-kenya-body-reset",
  product_type: "challenge",
  title: "90-Day Kenya Body Reset",
  description: "A full 90-day reset combining nutrition and movement.",
  price_kes: 2499,
  cover_image_url: "/img/covers/90-day-body-reset.jpg",
  audience_tags: ["women", "professionals"],
  duration_days: 90,
});

const ketoId = upsertProduct({
  slug: "keto-meal-plan",
  product_type: "meal_plan",
  title: "Kenyan Keto Meal Plan",
  description: "Low-carb meals using locally available ingredients.",
  price_kes: 1299,
  cover_image_url: "/img/covers/keto-meal-plan.jpg",
  audience_tags: ["keto"],
  duration_days: null,
});
addFile(ketoId, "keto-meal-plan.pdf", "Kenyan Keto Meal Plan (PDF)");

upsertProduct({
  slug: "pregnancy-meal-plan",
  product_type: "meal_plan",
  title: "Pregnancy Nutrition Meal Plan",
  description:
    "Balanced meals for each trimester. Not a substitute for medical advice -- consult your doctor.",
  price_kes: 1299,
  cover_image_url: "/img/covers/pregnancy-meal-plan.jpg",
  audience_tags: ["pregnancy"],
  duration_days: null,
});

const bundleId = upsertProduct({
  slug: "fitness-starter-bundle",
  product_type: "bundle",
  title: "Fitness Starter Bundle",
  description: "The 21-Day Flat Tummy Challenge plus the Kenyan Keto Meal Plan, bundled at a discount.",
  price_kes: 1799,
  cover_image_url: "/img/covers/fitness-starter-bundle.jpg",
  audience_tags: ["women", "keto"],
  duration_days: null,
});

const bundleExists = db
  .prepare("SELECT 1 FROM bundle_items WHERE bundle_product_id = ? AND child_product_id = ?")
  .get(bundleId, flatTummyId);
if (!bundleExists) {
  db.prepare("INSERT INTO bundle_items (bundle_product_id, child_product_id) VALUES (?, ?)").run(
    bundleId,
    flatTummyId
  );
  db.prepare("INSERT INTO bundle_items (bundle_product_id, child_product_id) VALUES (?, ?)").run(
    bundleId,
    ketoId
  );
}

console.log("Seed complete.");
