const session = require("express-session");
const db = require("../db");

const DAY_MS = 24 * 60 * 60 * 1000;

// A plain SQLite-backed session store, so we don't need connect-sqlite3 or
// any other session-store package -- most of those wrap a native SQLite
// driver, and native driver is exactly what segfaulted on Render before.
// This is a couple dozen lines against the same `sessions` table PitchIQ
// uses for the same purpose.
class SqliteSessionStore extends session.Store {
  constructor() {
    super();
    // Sweep expired rows every 15 minutes so the table doesn't grow forever.
    this.pruneInterval = setInterval(() => this.prune(), 15 * 60 * 1000);
    this.pruneInterval.unref();
  }

  prune() {
    try {
      db.prepare("DELETE FROM sessions WHERE expires < ?").run(Date.now());
    } catch (err) {
      console.error("session prune failed:", err);
    }
  }

  get(sid, cb) {
    try {
      const row = db.prepare("SELECT data, expires FROM sessions WHERE sid = ?").get(sid);
      if (!row) return cb(null, null);
      if (row.expires < Date.now()) {
        db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
        return cb(null, null);
      }
      cb(null, JSON.parse(row.data));
    } catch (err) {
      cb(err);
    }
  }

  set(sid, sessionData, cb) {
    try {
      const maxAge = (sessionData.cookie && sessionData.cookie.maxAge) || DAY_MS;
      const expires = Date.now() + maxAge;
      const data = JSON.stringify(sessionData);
      db.prepare(
        `INSERT INTO sessions (sid, data, expires) VALUES (?, ?, ?)
         ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires = excluded.expires`
      ).run(sid, data, expires);
      cb && cb(null);
    } catch (err) {
      cb && cb(err);
    }
  }

  destroy(sid, cb) {
    try {
      db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
      cb && cb(null);
    } catch (err) {
      cb && cb(err);
    }
  }

  touch(sid, sessionData, cb) {
    this.set(sid, sessionData, cb);
  }
}

module.exports = SqliteSessionStore;
