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
| Database | SQLite via Node's built-in `node:sqlite`, one file (no native addon — see note below) |
| Hosting | Render (same as PitchIQ) |
| Payments | Paystack — M-Pesa STK push + Airtel Money + cards via the `mobile_money` channel |
| Admin alerts | Telegram bot |
| Buyer alerts | Web Push (optional — skipped silently if VAPID keys aren't set) |
| Email delivery | Resend (NutriKenya sells individual downloads, so buyers need a link by email, unlike PitchIQ's subscription model) |
| App install | PWA (manifest + service worker); can be wrapped as an Android app later, same as PitchIQ |

> **Note on SQLite:** this uses Node's built-in `node:sqlite` module, not the
> `better-sqlite3` npm package. `better-sqlite3`'s native binary — even with
> no compile step involved at all — segfaulted on Render's runtime; `node:
> sqlite` is compiled into the Node binary itself, so there's nothing
> separate that can mismatch between build and runtime. It needs the
> `--experimental-sqlite` flag on Node 22 (already wired into the npm
> scripts) and logs a one-line experimental-feature warning on startup —
> that's expected, not an error.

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

4. **Create your admin account**:
   ```bash
   npm run create-admin -- you@example.com "a-strong-password"
   ```

5. **Run locally**
   ```bash
   npm run dev
   ```

6. **Add real catalogue content** by logging in at `/admin/login` and using
   the admin panel (`/admin`) to create products — upload a cover image and
   one or more deliverable files per product, right from the browser. The 6
   sample products from the seed step are placeholders; hide or delete them
   once your real catalogue is in. (You can still drop files directly into
   `uploads/private/` / `uploads/covers/` by hand if you'd rather edit
   `db/seed.js` yourself — the admin panel is just the easier path.)

## Accounts

- **Customers** can create an account (`/signup`) to see their order history
  and re-send their download email (`/account`) without digging up the
  original confirmation email. Guest checkout (no account) still works
  exactly as before — an order is only linked to an account when the buyer
  was signed in at checkout.
- **Admins** log in separately at `/admin/login`, using the same `users`
  table (an account becomes an admin via `npm run create-admin`, not via the
  signup form). The admin panel lets you create/edit/hide products, upload
  cover images and deliverable files, and pick a bundle's contents from your
  existing products.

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
- **UPLOADS_DIR**: same deal — point this at the same persistent disk (e.g.
  `/data/uploads`) so cover images and deliverable files you add through the
  admin panel survive a redeploy too. Render wipes the app's own code
  directory on every deploy; only the mounted disk persists.
- **SESSION_SECRET**: a long random string (`openssl rand -hex 32`) used to
  sign customer/admin login sessions. Set `NODE_ENV=production` on Render too
  — it's what makes session cookies `secure` (HTTPS-only).

## Deploying to Render (matching PitchIQ's setup)

1. Push this repo to a private GitHub repository.
2. Create a new **Web Service** on Render, connect the repo.
3. Build command: `npm install`. Start command: `npm start`.
4. Add a **persistent disk** (1 GB is plenty to start), mounted at `/data`.
   Set `DATABASE_PATH=/data/nutrikenya.db` and `UPLOADS_DIR=/data/uploads`.
5. Set all the environment variables above in Render's dashboard, including
   `SESSION_SECRET` and `NODE_ENV=production`.
6. Point your domain's DNS (e.g. via Cloudflare, same as PitchIQ) at the
   Render service.
7. Set **ADMIN_EMAIL** and **ADMIN_PASSWORD** as environment variables (any
   email + a password 8+ characters). The app seeds the sample catalogue and
   creates/confirms that admin login automatically on every boot — no Shell
   access needed, which matters because **Render's free plan doesn't offer a
   Shell tab at all** (see the note below on `npm run seed` / `create-admin`).
   Log in at `/admin/login` with those credentials and replace the sample
   products with your real ones.

   (If you're on a paid plan with Shell access, you can still run
   `npm run seed` / `npm run create-admin -- email password` manually instead
   — both are idempotent either way.)

> **Free plan warning:** Render's free web services have an *ephemeral
> filesystem* — it's wiped on every deploy, every manual restart, and every
> time the service spins down from inactivity (free instances sleep after
> ~15 minutes idle and reset on the next request). Without a paid plan's
> **persistent disk** mounted at `DATABASE_PATH`/`UPLOADS_DIR`, that means
> your SQLite database — every order, customer account, and admin-uploaded
> file — gets reset back to the auto-seeded sample catalogue on a regular
> basis. The auto-bootstrap above (step 7) makes that survivable rather than
> broken (the catalogue and your admin login always come back), but **real
> customer orders and uploaded files will still be lost** whenever it
> happens. If you intend to actually take payments on this site, upgrade to
> Render's Starter plan (or higher) and add a persistent disk — see step 4.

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
