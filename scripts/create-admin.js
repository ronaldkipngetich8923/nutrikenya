// One-off CLI to create (or promote) an admin user. Run via Render's Shell
// tab (Starter plan+) once the service is live:
//   npm run create-admin -- you@example.com "a-strong-password"
//
// On Render's free plan (no Shell access) set ADMIN_EMAIL + ADMIN_PASSWORD
// as environment variables instead -- server.js runs this same logic
// automatically on every boot, so the admin account appears without needing
// a shell at all. See lib/ensureAdmin.js.
require("dotenv").config();
const { ensureAdmin } = require("../lib/ensureAdmin");

const [, , email, password] = process.argv;

if (!email || !password) {
  console.error("Usage: npm run create-admin -- <email> <password>");
  process.exit(1);
}

try {
  const result = ensureAdmin(email, password);
  console.log(
    result.created
      ? `Created admin user ${result.email}.`
      : `Existing user ${result.email} is now an admin (password reset).`
  );
  console.log("Log in at /admin/login");
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
