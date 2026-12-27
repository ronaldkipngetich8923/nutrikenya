const path = require("path");
const fs = require("fs");
const { DatabaseSync } = require("node:sqlite");

// Using Node's own built-in SQLite (stable since Node 22) instead of
// better-sqlite3. The better-sqlite3 native binary -- even the bundled,
// portable prebuilt one, with no compile step involved at all -- segfaults
// at startup on Render's runtime (confirmed: disabling npm lifecycle
// scripts so no recompile could possibly happen made no difference, same
// crash). node:sqlite has no separate native addon: it's compiled into the
// official Node binary itself, so there's no ABI/CPU-baseline mismatch
// possible between "where it was built" and "where it runs".
const dbPath = process.env.DATABASE_PATH || path.join(__dirname, "nutrikenya.db");
fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });

const raw = new DatabaseSync(dbPath);

// node:sqlite's DatabaseSync has no .pragma()/.transaction() helpers like
// better-sqlite3 did. This thin wrapper adds just the bit of surface the
// rest of the app uses (.pragma, .exec, .prepare) so nothing else needs to
// change.
const db = {
  pragma(stmt) {
    raw.exec(`PRAGMA ${stmt}`);
  },
  exec(sql) {
    raw.exec(sql);
  },
  prepare(sql) {
    return raw.prepare(sql);
  },
};

// Default rollback journal mode (no WAL): WAL needs a shared-memory mmap
// segment that some sandboxed container runtimes don't fully support.
// busy_timeout avoids "database is locked" errors under brief overlapping
// writes from this single small Express process.
db.pragma("journal_mode = DELETE");
db.pragma("busy_timeout = 5000");

const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
db.exec(schema);

// `CREATE TABLE IF NOT EXISTS` above only takes effect for a brand-new
// database file. A database that already exists (e.g. the live one on
// Render, created before accounts existed) keeps its old `orders` shape
// forever unless we add the missing column by hand.
const orderColumns = db.prepare("PRAGMA table_info(orders)").all().map((c) => c.name);
if (!orderColumns.includes("user_id")) {
  db.exec("ALTER TABLE orders ADD COLUMN user_id TEXT REFERENCES users(id)");
}

module.exports = db;
