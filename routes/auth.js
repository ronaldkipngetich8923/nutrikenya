const express = require("express");
const bcrypt = require("bcryptjs");
const { randomUUID } = require("crypto");
const db = require("../db");

const router = express.Router();

router.get("/signup", (req, res) => {
  if (req.user) return res.redirect("/account");
  res.render("signup", { title: "Create your account", error: null, email: "" });
});

router.post("/signup", (req, res) => {
  const { email, phone, password, confirm } = req.body;
  const render = (error) => res.status(400).render("signup", { title: "Create your account", error, email: email || "" });

  if (!email || !password) return render("Email and password are required.");
  if (password.length < 8) return render("Password must be at least 8 characters.");
  if (password !== confirm) return render("Passwords don't match.");

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) return render("An account with that email already exists. Try logging in instead.");

  const id = randomUUID();
  const passwordHash = bcrypt.hashSync(password, 10);
  db.prepare("INSERT INTO users (id, email, phone, password_hash) VALUES (?, ?, ?, ?)").run(
    id,
    email,
    phone || null,
    passwordHash
  );

  req.session.userId = id;
  res.redirect("/account");
});

router.get("/login", (req, res) => {
  if (req.user) return res.redirect("/account");
  res.render("login", { title: "Log in", error: null, email: "", next: req.query.next || "" });
});

router.post("/login", (req, res) => {
  const { email, password } = req.body;
  const next = req.body.next || "";
  const render = (error) =>
    res.status(400).render("login", { title: "Log in", error, email: email || "", next });

  if (!email || !password) return render("Email and password are required.");

  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return render("Incorrect email or password.");
  }

  req.session.userId = user.id;
  res.redirect(next && next.startsWith("/") ? next : "/account");
});

router.post("/logout", (req, res) => {
  req.session.destroy(() => res.redirect("/"));
});

module.exports = router;
