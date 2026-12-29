-- NutriKenya on SQLite (matches the Postgres version's shape, adapted for
-- better-sqlite3: TEXT primary keys holding UUID strings, JSON-encoded arrays
-- for audience_tags since SQLite has no native array type).

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  product_type TEXT NOT NULL CHECK (product_type IN ('ebook', 'challenge', 'bundle', 'meal_plan')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_kes REAL NOT NULL,
  cover_image_url TEXT,
  audience_tags TEXT NOT NULL DEFAULT '[]',   -- JSON array, e.g. ["keto","pregnancy"]
  duration_days INTEGER,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS product_files (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,   -- path relative to uploads/private/
  file_label TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bundle_items (
  bundle_product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  child_product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  PRIMARY KEY (bundle_product_id, child_product_id)
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  phone TEXT,
  password_hash TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- express-session storage. sid is the session id; expires is an epoch-ms
-- timestamp so pruning expired rows is a plain integer comparison.
CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),   -- nullable: guest checkout is still allowed
  buyer_email TEXT NOT NULL,
  buyer_phone TEXT,
  total_kes REAL NOT NULL,
  payment_method TEXT,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed')),
  paystack_reference TEXT UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id),
  unit_price_kes REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY,
  order_item_id TEXT NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  file_label TEXT NOT NULL,
  download_token TEXT UNIQUE NOT NULL,
  sent_at TEXT,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  order_id TEXT REFERENCES orders(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  keys_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Real customer testimonials, added by hand via /admin/testimonials. Never
-- seeded with sample data -- a blank table means the site shows no
-- testimonials/star-ratings until real ones are added, rather than ever
-- displaying an invented review as if it were a genuine customer's.
CREATE TABLE IF NOT EXISTS testimonials (
  id TEXT PRIMARY KEY,
  product_id TEXT REFERENCES products(id) ON DELETE CASCADE,  -- NULL = general/site-wide testimonial
  author_name TEXT NOT NULL,
  author_location TEXT,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body TEXT NOT NULL,
  is_published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_testimonials_product ON testimonials (product_id);

CREATE TABLE IF NOT EXISTS subscribers (
  id TEXT PRIMARY KEY,
  first_name TEXT,
  email TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_products_type ON products (product_type);
CREATE INDEX IF NOT EXISTS idx_deliveries_token ON deliveries (download_token);
