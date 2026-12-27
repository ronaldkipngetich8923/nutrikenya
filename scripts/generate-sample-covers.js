// Generates simple, original placeholder cover images (SVG) for the sample
// catalogue in db/seed.js, using the site's own brand colors. These are NOT
// photos -- just clean text-on-color cards so the storefront looks right out
// of the box. Swap them for real photography any time via the admin panel.
const fs = require("fs");
const path = require("path");

const COVERS_DIR = path.join(__dirname, "..", "public", "img", "covers");
fs.mkdirSync(COVERS_DIR, { recursive: true });

const GREEN = "#1E7A4C";
const GREEN_DARK = "#145C38";
const AMBER = "#F2A33C";

function wrapLines(title, maxCharsPerLine) {
  const words = title.split(" ");
  const lines = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxCharsPerLine && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function escapeXml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function makeCover({ slug, title, kicker, accent }) {
  const width = 640;
  const height = 480;
  const lines = wrapLines(title, 16);
  const lineHeight = 52;
  const startY = height / 2 - ((lines.length - 1) * lineHeight) / 2 + 10;

  const textLines = lines
    .map(
      (line, i) =>
        `<text x="50%" y="${startY + i * lineHeight}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="42" fill="#ffffff">${escapeXml(
          line
        )}</text>`
    )
    .join("\n    ");

  const svg = `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${GREEN}" />
      <stop offset="100%" stop-color="${GREEN_DARK}" />
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)" />
  <rect x="0" y="0" width="${width}" height="10" fill="${accent || AMBER}" />
  <text x="50%" y="70" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="20" letter-spacing="2" fill="${
    accent || AMBER
  }">${escapeXml((kicker || "").toUpperCase())}</text>
    ${textLines}
  <text x="50%" y="${height - 36}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="600" font-size="16" fill="#e8f3ec">NutriKenya</text>
</svg>`;

  fs.writeFileSync(path.join(COVERS_DIR, `${slug}.svg`), svg, "utf8");
}

const covers = [
  { slug: "20-kenyan-protein-meals", kicker: "Ebook", title: "20 Kenyan Protein Meals" },
  { slug: "21-day-flat-tummy", kicker: "21-Day Challenge", title: "Flat Tummy Challenge" },
  { slug: "90-day-kenya-body-reset", kicker: "90-Day Challenge", title: "Kenya Body Reset" },
  { slug: "keto-meal-plan", kicker: "Meal Plan", title: "Kenyan Keto Meal Plan" },
  { slug: "pregnancy-meal-plan", kicker: "Meal Plan", title: "Pregnancy Nutrition Plan" },
  { slug: "fitness-starter-bundle", kicker: "Bundle", title: "Fitness Starter Bundle", accent: "#c4a1ff" },
  { slug: "14-day-no-starch-no-sugar", kicker: "14-Day Challenge", title: "No-Starch No-Sugar Challenge" },
  { slug: "30-day-calorie-deficit", kicker: "30-Day Challenge", title: "Kenyan Calorie Deficit Challenge" },
];

for (const c of covers) makeCover(c);
console.log(`Generated ${covers.length} sample cover images in public/img/covers/`);
