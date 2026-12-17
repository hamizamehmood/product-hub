# Hemi's Store (`product-hub`)

Live production domain: [https://product-hub-gamma-red.vercel.app/](https://product-hub-gamma-red.vercel.app/)

Modern e-commerce storefront with real product photography, shopping cart drawer, checkout flow, and an admin dashboard for managing live customer orders and product inventory — powered by **Vercel Serverless Functions** + **Supabase (PostgreSQL)**.

---

## Deploy & Sync with Vercel + Supabase

### 1. Run the Database Schema in Supabase
1. Open your project in [Supabase Dashboard](https://supabase.com/dashboard).
2. Go to **SQL Editor → New Query**.
3. Copy and paste the full contents of `supabase.sql` and click **Run**.
   - Creates `admins`, `products`, `orders`, and `order_items` tables.
   - Seeds **10 realistic products**, the default admin (`admin` / `admin123`), and **2 sample orders**.

### 2. Attach Supabase to Vercel
In **Vercel Dashboard → `product-hub` → Settings → Environment Variables** (or via **Integrations → Supabase**), add:

| Variable | Value |
|---|---|
| `SUPABASE_URL` | Your Supabase Project URL (`https://<ref>.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Your Supabase `service_role` key (Project Settings → API) |
| `SITE_URL` | `https://product-hub-gamma-red.vercel.app` |
| `ADMIN_SESSION_SECRET` | *(Optional)* Any random 32+ character string |

### 3. Deploy & Verify
1. Push your changes to GitHub `main` (Vercel auto-deploys to `https://product-hub-gamma-red.vercel.app/`).
2. Open `https://product-hub-gamma-red.vercel.app/api?action=health` — you should see:
   ```json
   {
     "success": true,
     "domain": "https://product-hub-gamma-red.vercel.app",
     "supabaseConfigured": true,
     "productsCount": 10
   }
   ```
3. Visit [https://product-hub-gamma-red.vercel.app/](https://product-hub-gamma-red.vercel.app/) and sign in to `#admin` with `admin` / `admin123`.
