const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");

const dbPath = process.env.DATABASE_PATH || path.join(__dirname, "nutrikenya.db");
fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });

const db = new Database(dbPath);
// NOTE: deliberately NOT using `journal_mode = WAL` here. WAL relies on a
// shared-memory mmap segment, which crashes (segfault, no JS-catchable error)
// on several sandboxed/container PaaS runtimes -- Render included. The
// default rollback-journal mode is slightly slower under heavy concurrent
// writes but is the safe choice for a single small Express process like
// this one. busy_timeout avoids "database is locked" errors under brief
// overlapping writes instead.
db.pragma("journal_mode = DELETE");
db.pragma("busy_timeout = 5000");

const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
db.exec(schema);

module.exports = db;
