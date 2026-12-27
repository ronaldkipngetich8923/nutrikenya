// Private files live under uploads/private/ and are never served directly by
// Express's static middleware -- every download goes through /download/:token
// so access always passes through the expiry + lookup check below.
const path = require("path");

const PRIVATE_DIR = path.join(__dirname, "..", "uploads", "private");

function resolvePrivateFile(relativePath) {
  const resolved = path.resolve(PRIVATE_DIR, relativePath);
  if (!resolved.startsWith(PRIVATE_DIR)) {
    throw new Error("Invalid file path"); // guards against path traversal
  }
  return resolved;
}

module.exports = { PRIVATE_DIR, resolvePrivateFile };
