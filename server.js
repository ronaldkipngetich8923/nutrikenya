require("dotenv").config();
const express = require("express");
const path = require("path");

require("./db"); // ensures schema is created before routes run

const storefrontRoutes = require("./routes/storefront");
const apiRoutes = require("./routes/api");
const downloadRoutes = require("./routes/download");

const app = express();

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(express.static(path.join(__dirname, "public")));

// Webhook route needs the raw body, so it's mounted before the JSON parser
// and parses its own body inside routes/api.js.
app.use("/api", apiRoutes);

app.use(express.json());
app.use("/download", downloadRoutes);
app.use("/", storefrontRoutes);

app.use((req, res) => {
  res.status(404).render("404", { title: "Not found" });
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`NutriKenya running on http://localhost:${port}`);
});
