const db = require("../db");

// Reads req.session.userId (if any) and attaches the matching user row to
// req.user and res.locals.user (so views can show "Hi <name>" / login links
// without every route having to pass it in explicitly).
function attachUser(req, res, next) {
  req.user = null;
  if (req.session && req.session.userId) {
    req.user = db
      .prepare("SELECT id, email, phone, is_admin FROM users WHERE id = ?")
      .get(req.session.userId) || null;
  }
  res.locals.user = req.user;
  // Lets the footer newsletter form show a confirmation/error after the
  // /subscribe redirect, on whatever page the visitor submitted it from,
  // without every route having to pass it in explicitly.
  res.locals.subscribed = req.query.subscribed || null;
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    const next_ = encodeURIComponent(req.originalUrl);
    return res.redirect(`/login?next=${next_}`);
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.user || !req.user.is_admin) return res.redirect("/admin/login");
  next();
}

module.exports = { attachUser, requireAuth, requireAdmin };
