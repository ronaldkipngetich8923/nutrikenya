const { Resend } = require("resend");

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

// Sends one confirmation email listing every file in the order -- for a
// bundle this lists each child file by name, not just the bundle title.
async function sendDeliveryEmail({ toEmail, orderTitle, files, whatsappNumber }) {
  if (!resend) {
    console.warn("RESEND_API_KEY not set -- skipping delivery email (files are still saved).");
    return;
  }
  const fileListHtml = files.map((f) => `<li><a href="${f.url}">${f.label}</a></li>`).join("");
  await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL,
    to: toEmail,
    subject: `Your download: ${orderTitle}`,
    html: `
      <p>Thanks for your purchase of <strong>${orderTitle}</strong>.</p>
      <p>Your file${files.length > 1 ? "s" : ""}:</p>
      <ul>${fileListHtml}</ul>
      <p>Links expire in 7 days. Need a resend, or have a question?
         <a href="https://wa.me/${whatsappNumber}">Message us on WhatsApp</a>.</p>
    `,
  });
}

module.exports = { sendDeliveryEmail };
