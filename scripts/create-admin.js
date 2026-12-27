// One-off CLI to create (or promote) an admin user. Run via Render's Shell
// tab once the service is live:
//   npm run create-admin -- you@example.com "a-strong-password"
require("dotenv").config();
const { randomUUID } = require("crypto");
const bcrypt = require("bcryptjs");
const db = require("../db");

const [, , email, password] = process.argv;

if (!email || !password) {
  console.error("Usage: npm run create-admin -- <email> <password>");
  process.exit(1);
}
if (password.length < 8) {
  console.error("Password must be at least 8 characters.");
  process.exit(1);
}

const passwordHash = bcrypt.hashSync(password, 10);
const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);

if (existing) {
  db.prepare("UPDATE users SET password_hash = ?, is_admin = 1 WHERE id = ?").run(passwordHash, existing.id);
  console.log(`Existing user ${email} is now an admin (password reset).`);
} else {
  const id = randomUUID();
  db.prepare("INSERT INTO users (id, email, password_hash, is_admin) VALUES (?, ?, ?, 1)").run(
    id,
    email,
    passwordHash
  );
  console.log(`Created admin user ${email}.`);
}
console.log("Log in at /admin/login");
