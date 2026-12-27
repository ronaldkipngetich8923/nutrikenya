// Creates (or promotes + resets the password of) an admin user. Used both
// by the `npm run create-admin` CLI and by the auto-bootstrap in server.js
// (for Render's free plan, which has no Shell access to run CLI scripts).
const { randomUUID } = require("crypto");
const bcrypt = require("bcryptjs");
const db = require("../db");

function ensureAdmin(email, password) {
  if (!email || !password) {
    throw new Error("ensureAdmin requires an email and password");
  }
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);

  if (existing) {
    db.prepare("UPDATE users SET password_hash = ?, is_admin = 1 WHERE id = ?").run(
      passwordHash,
      existing.id
    );
    return { email, created: false };
  }

  const id = randomUUID();
  db.prepare("INSERT INTO users (id, email, password_hash, is_admin) VALUES (?, ?, ?, 1)").run(
    id,
    email,
    passwordHash
  );
  return { email, created: true };
}

module.exports = { ensureAdmin };
