# Little Moments — Cute & Aesthetic Monthly Digital Diary

Full-stack responsive (Mobile + Laptop) digital diary & monthly scrapbook built on **Cloudflare Workers**, **Cloudflare D1 (SQLite)**, **Cloudflare R2 (Object Storage)**, and **Cloudflare Edge Auth / Zero Trust Access**.

---

## 1. Run Locally on Your Laptop

1. **Install Node.js (v20+)** and unzip this folder.
2. Open a terminal inside `little-moments-diary/` and install dependencies:
   ```bash
   npm install
   ```
3. Initialize the local Cloudflare D1 SQLite database:
   ```bash
   npm run db:local
   ```
4. Start the local dev server (runs both React frontend & Cloudflare Worker + local R2/D1):
   ```bash
   npm run dev
   ```
5. Open the URL shown in the terminal (usually `http://localhost:5173`).
   - Enter the default local passcode **`1234`** on the Cloudflare Auth screen to unlock your scrapbook.

---

## 2. Deploy to Cloudflare

1. **Log in to Wrangler CLI:**
   ```bash
   npx wrangler login
   ```
2. **Create your production D1 database and R2 bucket:**
   ```bash
   npx wrangler d1 create little-moments-db
   npx wrangler r2 bucket create little-moments-photos
   ```
3. Copy the `database_id` printed by the D1 command and paste it into `wrangler.jsonc` replacing `"REPLACE_WITH_YOUR_D1_DATABASE_ID"`.
4. **Create the tables in your production D1 database:**
   ```bash
   npm run db:remote
   ```
5. **Set your private production passcode & signing secret:**
   ```bash
   npx wrangler secret put DIARY_PASSCODE
   npx wrangler secret put AUTH_SECRET
   ```
6. **Build and deploy to Cloudflare:**
   ```bash
   npm run deploy
   ```

### Optional: Enable Cloudflare Zero Trust Access (Email OTP Login)
If you want Cloudflare to handle Email One-Time-PIN login before anyone even reaches your Worker:
1. Open the **Cloudflare Zero Trust Dashboard** → **Access** → **Applications** → **Add an application** → **Self-hosted**.
2. Enter your deployed `*.workers.dev` (or custom domain) URL.
3. Add an **Allow** policy with your email address (`Emails` → `you@example.com`).
4. The app automatically detects Cloudflare Access (`Cf-Access-Authenticated-User-Email`) and logs you in seamlessly!
