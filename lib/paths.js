const path = require("path");
const fs = require("fs");

// On Render, the app code itself is redeployed (and its filesystem wiped)
// on every deploy -- only a mounted persistent disk survives. Point
// UPLOADS_DIR at that disk in production (e.g. /data/uploads); it defaults
// to a local ./uploads folder for development.
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, "..", "uploads");
const PRIVATE_DIR = path.join(UPLOADS_DIR, "private"); // deliverable files, never served directly
const COVERS_DIR = path.join(UPLOADS_DIR, "covers"); // cover images, served at /covers

fs.mkdirSync(PRIVATE_DIR, { recursive: true });
fs.mkdirSync(COVERS_DIR, { recursive: true });

module.exports = { UPLOADS_DIR, PRIVATE_DIR, COVERS_DIR };
