const fetch = require("node-fetch");

// Admin-facing order alert -- same pattern PitchIQ uses for its own ops
// notifications, repurposed here for "new paid order" instead of "tips posted".
async function notifyAdmin(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !chatId) return; // optional -- silently skip if not configured

  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "Markdown" }),
    });
  } catch (err) {
    console.error("Telegram notify failed:", err.message);
  }
}

module.exports = { notifyAdmin };
