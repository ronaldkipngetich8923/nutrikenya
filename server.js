require("dotenv").config();
const express = require("express");
const session = require("express-session");
const path = require("path");

require("./db"); // ensures schema is created before routes run

const SqliteSessionStore = require("./lib/sessionStore");
const { attachUser } = require("./lib/auth");
const { COVERS_DIR } = require("./lib/paths");

const storefrontRoutes = require("./routes/storefront");
const apiRoutes = require("./routes/api");
const downloadRoutes = require("./routes/download");
const authRoutes = require("./routes/auth");
const accountRoutes = require("./routes/account");
const adminRoutes = require("./routes/admin");

const app = express();

// Render terminates TLS at its own edge and forwards plain HTTP, so Express
// needs this to know the original request was HTTPS -- otherwise secure
// session cookies would never get set.
app.set("trust proxy", 1);

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.static(path.join(__dirname, "public")));
app.use("/covers", express.static(COVERS_DIR)); // admin-uploaded cover images

app.use(
  session({
    store: new SqliteSessionStore(),
    secret: process.env.SESSION_SECRET || "dev-secret-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 30 * 24 * 60 * 60 * 1000,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    },
  })
);
app.use(attachUser);

// Webhook route needs the raw body, so it's mounted before the JSON parser
// and parses its own body inside routes/api.js.
app.use("/api", apiRoutes);

app.use(express.json());
app.use(express.urlencoded({ extended: true })); // signup/login/admin forms
app.use("/download", downloadRoutes);
app.use("/", authRoutes);
app.use("/account", accountRoutes);
app.use("/admin", adminRoutes);
app.use("/", storefrontRoutes);

app.use((req, res) => {
  res.status(404).render("404", { title: "Not found" });
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`NutriKenya running on http://localhost:${port}`);
});
