# NutriKenya — Express + EJS + SQLite

A rebuild of NutriKenya on the same stack as pitchiqtips.com: Node.js/Express,
EJS server-rendered views, a single SQLite file, Paystack for payment,
Telegram for admin alerts, Web Push for buyer alerts, and an installable PWA.
Catalogue model matches the expansion plan: ebooks, time-bound challenges,
multi-file bundles, and tagged meal plans.

## Stack

| Part | Technology |
| --- | --- |
| Server | Node.js + Express |
| Views | EJS templates, own CSS/JS (no frontend framework) |
| Database | SQLite via `better-sqlite3`, one file |
| Hosting | Render (same as PitchIQ) |
| Payments | Paystack — M-Pesa STK push + Airtel Money + cards via the `mobile_money` channel |
| Admin alerts | Telegram bot |
| Buyer alerts | Web Push (optional — skipped silently if VAPID keys aren't set) |
| Email delivery | Resend (NutriKenya sells individual downloads, so buyers need a link by email, unlike PitchIQ's subscription model) |
| App install | PWA (manifest + service worker); can be wrapped as an Android app later, same as PitchIQ |

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Copy `.env.example` to `.env`** and fill in the values (see below).

3. **Seed the database** (creates `db/nutrikenya.db` and inserts a sample
   catalogue — one of each product type, including a working bundle):
   ```bash
   npm run seed
   ```

4. **Add real product files.** Drop your PDFs into `uploads/private/` using
   the same filenames referenced in `db/seed.js` (or edit the seed to match
   your files). These are never served as static files — every download goes
   through `/download/:token` so access always passes the expiry check.

5. **Add real cover images** to `public/img/covers/` (referenced from the
   seed as `/img/covers/<name>.jpg`).

6. **Run locally**
   ```bash
   npm run dev
   ```

## Environment variables

- **Paystack**: create a Kenya merchant account, enable M-Pesa under
  Settings → Payments, and set `PAYSTACK_SECRET_KEY`. Point a webhook at
  `https://yourdomain.co.ke/api/paystack/webhook`.
- **Telegram**: message [@BotFather](https://t.me/BotFather) to create a bot
  and get `TELEGRAM_BOT_TOKEN`; message your bot once, then fetch
  `https://api.telegram.org/bot<token>/getUpdates` to find your
  `TELEGRAM_ADMIN_CHAT_ID`.
- **Web Push**: run `npx web-push generate-vapid-keys` and set
  `WEBPUSH_PUBLIC_KEY` / `WEBPUSH_PRIVATE_KEY`. Optional — the app runs fine
  without it, same as PitchIQ treats its SMS channel as optional.
- **Resend**: verify a sending domain, set `RESEND_API_KEY` and
  `RESEND_FROM_EMAIL`.
- **DATABASE_PATH**: on Render, point this at your persistent disk mount
  (e.g. `/data/nutrikenya.db`) — without a disk, SQLite writes are lost on
  every redeploy.

## Deploying to Render (matching PitchIQ's setup)

1. Push this repo to a private GitHub repository.
2. Create a new **Web Service** on Render, connect the repo.
3. Build command: `npm install`. Start command: `npm start`.
4. Add a **persistent disk** (1 GB is plenty to start), mounted at `/data`.
   Set `DATABASE_PATH=/data/nutrikenya.db` and store uploaded files under a
   disk-backed path too if you want them to survive redeploys — either move
   `uploads/private` onto the same disk, or keep using R2/S3 for files if you
   outgrow local disk.
5. Set all the environment variables above in Render's dashboard.
6. Point your domain's DNS (e.g. via Cloudflare, same as PitchIQ) at the
   Render service.
7. Run `npm run seed` once via Render's shell (or a one-off job) to
   initialize the catalogue.

## Known limitation (same one flagged for PitchIQ)

Everything — catalogue, orders, and delivery tokens — lives in one SQLite
file. That's simple and cheap, but back it up regularly (Render disk
snapshots, or a scheduled `litestream`/cron copy to object storage) since
there's no redundancy by default.

## Catalogue model

One `products` table with a `product_type` column (`ebook`, `challenge`,
`bundle`, `meal_plan`). A bundle references its children via `bundle_items`;
on purchase, every child's file is delivered and listed by name in one email.
Audience tags (`keto`, `pregnancy`, `diabetes`, etc.) are stored as a JSON
array and used for the catalogue filter chips. Products tagged `pregnancy`
or `diabetes` automatically show a medical disclaimer on their product page.

## Not included yet

- Telegram/WhatsApp as a *delivery* channel (only used for alerts here,
  since NutriKenya sells files, not daily tips) — could be added as another
  way to receive your download link if you want parity with PitchIQ's
  distribution model.
- Automated SQLite backups (flagged above — set this up before going live).
- Android app wrapper (PitchIQ hasn't built theirs yet either).
