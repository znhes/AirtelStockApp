# Supabase + Netlify Setup Guide

This guide walks you through setting up the Airtel Distribution Stock app from scratch — no prior Supabase or Netlify knowledge required.

---

## 1. Create a Supabase Project

1. Go to [supabase.com](https://supabase.com) and sign up for a free account (or sign in).
2. Click **New Project**, choose your organisation, enter a project name (e.g. `airtel-distri`), and set a strong database password(123@Hamid0483). Click **Create new project**.
3. Wait ~2 minutes for the project to provision.
4. Go to **Settings → API** in the left sidebar. Note down:
   - **Project URL** — looks like `https://abcdefghijkl.supabase.co`
   - **anon public** key — the long JWT under "Project API keys"
5. Also note the **service_role** key on the same page (you will need it for Netlify). **Never commit this key to version control.**

---

## 2. Run Schema SQL

Open the **SQL Editor** in the Supabase dashboard (left sidebar → SQL Editor → New query) and paste and run the following SQL:

```sql
-- ============================================================
-- 1. profiles
-- ============================================================
CREATE TABLE public.profiles (
  id           UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  role         TEXT NOT NULL CHECK (role IN ('Admin', 'Manager', 'Approver', 'FSC'))
);

-- ============================================================
-- 2. daily_stocks
-- ============================================================
CREATE TABLE public.daily_stocks (
  id             UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  date           DATE        NOT NULL,
  opening_amount NUMERIC     NOT NULL DEFAULT 0,
  opening_sim    INTEGER     NOT NULL DEFAULT 0,
  flexy          NUMERIC     NOT NULL DEFAULT 0,
  flexy_claim1   NUMERIC     NOT NULL DEFAULT 0,
  flexy_claim2   NUMERIC     NOT NULL DEFAULT 0,
  sim            INTEGER     NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ DEFAULT now(),
  created_by     UUID        REFERENCES auth.users(id),
  UNIQUE (date)
);

-- ============================================================
-- 3. allocations
-- ============================================================
CREATE TABLE public.allocations (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  date            DATE        NOT NULL,
  fsc_id          UUID        NOT NULL REFERENCES public.profiles(id),
  opening_balance NUMERIC     NOT NULL DEFAULT 0,
  opening_sim     INTEGER     NOT NULL DEFAULT 0,
  auto_refill1    NUMERIC     NOT NULL DEFAULT 0,
  auto_refill2    NUMERIC     NOT NULL DEFAULT 0,
  auto_refill3    NUMERIC     NOT NULL DEFAULT 0,
  ec_manual1      NUMERIC     NOT NULL DEFAULT 0,
  ec_manual2      NUMERIC     NOT NULL DEFAULT 0,
  sim             INTEGER     NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ DEFAULT now(),
  created_by      UUID        REFERENCES auth.users(id),
  UNIQUE (date, fsc_id)
);

-- ============================================================
-- 4. sales
-- ============================================================
CREATE TABLE public.sales (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  date             DATE        NOT NULL,
  fsc_id           UUID        NOT NULL REFERENCES public.profiles(id),
  allocation_id    UUID        REFERENCES public.allocations(id),
  opening_balance  NUMERIC     DEFAULT 0,
  auto_refill1     NUMERIC     DEFAULT 0,
  auto_refill2     NUMERIC     DEFAULT 0,
  auto_refill3     NUMERIC     DEFAULT 0,
  ec_manual1       NUMERIC     DEFAULT 0,
  ec_manual2       NUMERIC     DEFAULT 0,
  sim              INTEGER     DEFAULT 0,
  opening_sim      INTEGER     DEFAULT 0,
  closing_balance  NUMERIC     NOT NULL DEFAULT 0,
  closing_sim      INTEGER     NOT NULL DEFAULT 0,
  previous_short   NUMERIC     DEFAULT 0,
  sale_total       NUMERIC     DEFAULT 0,
  sale_amount      NUMERIC     NOT NULL DEFAULT 0,
  short_amount     NUMERIC     DEFAULT 0,
  remarks          TEXT        DEFAULT '',
  status           TEXT        NOT NULL DEFAULT 'Draft'
                               CHECK (status IN ('Draft','Pending','Approved','Rejected')),
  submitted_by     UUID        REFERENCES auth.users(id),
  submitted_at     TIMESTAMPTZ,
  reviewed_by      UUID        REFERENCES auth.users(id),
  reviewed_at      TIMESTAMPTZ,
  review_note      TEXT        DEFAULT '',
  created_at       TIMESTAMPTZ DEFAULT now(),
  created_by       UUID        REFERENCES auth.users(id)
);
```

---

## 3. Enable RLS and Apply Policies

In the same SQL Editor, run the following SQL to enable Row-Level Security and create all required policies:

```sql
-- ============================================================
-- Enable RLS on all tables
-- ============================================================
ALTER TABLE public.profiles     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_stocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.allocations  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales        ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- profiles policies
-- ============================================================
CREATE POLICY "profiles: authenticated users can read"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "profiles: admin can insert"
  ON public.profiles FOR INSERT
  TO authenticated
  WITH CHECK (
    (auth.jwt() -> 'user_metadata' ->> 'role') = 'Admin'
  );

CREATE POLICY "profiles: admin can update"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (
    (auth.jwt() -> 'user_metadata' ->> 'role') = 'Admin'
  );

-- ============================================================
-- daily_stocks policies
-- ============================================================
CREATE POLICY "daily_stocks: authenticated users can read"
  ON public.daily_stocks FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "daily_stocks: admin or manager can write"
  ON public.daily_stocks FOR INSERT
  TO authenticated
  WITH CHECK (
    (auth.jwt() -> 'user_metadata' ->> 'role') IN ('Admin', 'Manager')
  );

CREATE POLICY "daily_stocks: admin or manager can update"
  ON public.daily_stocks FOR UPDATE
  TO authenticated
  USING (
    (auth.jwt() -> 'user_metadata' ->> 'role') IN ('Admin', 'Manager')
  );

CREATE POLICY "daily_stocks: admin or manager can delete"
  ON public.daily_stocks FOR DELETE
  TO authenticated
  USING (
    (auth.jwt() -> 'user_metadata' ->> 'role') IN ('Admin', 'Manager')
  );

-- ============================================================
-- allocations policies
-- ============================================================
CREATE POLICY "allocations: authenticated users can read"
  ON public.allocations FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "allocations: admin or manager can write"
  ON public.allocations FOR INSERT
  TO authenticated
  WITH CHECK (
    (auth.jwt() -> 'user_metadata' ->> 'role') IN ('Admin', 'Manager')
  );

CREATE POLICY "allocations: admin or manager can update"
  ON public.allocations FOR UPDATE
  TO authenticated
  USING (
    (auth.jwt() -> 'user_metadata' ->> 'role') IN ('Admin', 'Manager')
  );

CREATE POLICY "allocations: admin or manager can delete"
  ON public.allocations FOR DELETE
  TO authenticated
  USING (
    (auth.jwt() -> 'user_metadata' ->> 'role') IN ('Admin', 'Manager')
  );

-- ============================================================
-- sales policies
-- ============================================================
-- SELECT: Admin/Manager/Approver see all; FSC sees own rows only
CREATE POLICY "sales: non-fsc read all"
  ON public.sales FOR SELECT
  TO authenticated
  USING (
    (auth.jwt() -> 'user_metadata' ->> 'role') IN ('Admin', 'Manager', 'Approver')
  );

CREATE POLICY "sales: fsc reads own"
  ON public.sales FOR SELECT
  TO authenticated
  USING (
    (auth.jwt() -> 'user_metadata' ->> 'role') = 'FSC'
    AND fsc_id = auth.uid()
  );

-- INSERT: FSC, Manager, Admin
CREATE POLICY "sales: fsc manager admin can insert"
  ON public.sales FOR INSERT
  TO authenticated
  WITH CHECK (
    (auth.jwt() -> 'user_metadata' ->> 'role') IN ('Admin', 'Manager', 'FSC')
  );

-- UPDATE Draft: owner or Admin/Manager
CREATE POLICY "sales: owner or admin/manager can update draft"
  ON public.sales FOR UPDATE
  TO authenticated
  USING (
    status = 'Draft'
    AND (
      fsc_id = auth.uid()
      OR (auth.jwt() -> 'user_metadata' ->> 'role') IN ('Admin', 'Manager')
    )
  );

-- UPDATE Pending: Approver, Admin, Manager (approve/reject)
CREATE POLICY "sales: approver can update pending"
  ON public.sales FOR UPDATE
  TO authenticated
  USING (
    status = 'Pending'
    AND (auth.jwt() -> 'user_metadata' ->> 'role') IN ('Admin', 'Manager', 'Approver')
  );

-- DELETE: owner or Admin, Draft rows only
CREATE POLICY "sales: owner or admin can delete draft"
  ON public.sales FOR DELETE
  TO authenticated
  USING (
    status = 'Draft'
    AND (
      fsc_id = auth.uid()
      OR (auth.jwt() -> 'user_metadata' ->> 'role') = 'Admin'
    )
  );
```

---

## 4. Create the Admin User

Before running seed data, you need to create the Admin user in Supabase Auth.

1. In the Supabase dashboard, go to **Authentication → Users**.
2. Click **Add user → Create new user**.
3. Enter the admin's email address and a strong password. Click **Create user**.
4. Note the UUID that Supabase assigns to this user — you will need it in the next step.

> **Note:** The `seedState` password from the old app (`admin`) does **not** apply. The admin must use the email and password set here.

---

## 5. Run Seed SQL

In the SQL Editor, paste and run the following seed script, replacing the placeholders with real values:

```sql
-- ============================================================
-- Seed: admin user profile
-- Replace <ADMIN_UUID> with the UUID from Authentication → Users
-- Replace <ADMIN_DISPLAY_NAME> with the admin's display name
-- ============================================================
INSERT INTO public.profiles (id, display_name, role)
VALUES ('<ADMIN_UUID>', '<ADMIN_DISPLAY_NAME>', 'Admin');

-- ============================================================
-- Seed: demo daily stock (today's date)
-- ============================================================
INSERT INTO public.daily_stocks (date, opening_amount, opening_sim, flexy, flexy_claim1, flexy_claim2, sim)
VALUES (CURRENT_DATE, 25000, 25, 50000, 5000, 3000, 200);

-- ============================================================
-- Seed: demo FSC allocation
-- First insert a demo FSC user (or skip if you will create FSC users via the app)
-- Replace <FSC_UUID> with the UUID of an FSC user profile row
-- ============================================================
-- INSERT INTO public.allocations (date, fsc_id, opening_balance, opening_sim,
--   auto_refill1, auto_refill2, auto_refill3, ec_manual1, ec_manual2, sim)
-- VALUES (CURRENT_DATE, '<FSC_UUID>', 10000, 10, 8000, 3000, 0, 2000, 0, 50);
```

---

## 6. Local Development

1. Copy `.env.example` to `.env` at the project root:
   ```
   cp .env.example .env
   ```
2. Open `.env` and fill in your real values:
   ```
   VITE_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key-here
   ```
3. Start the development server:
   ```
   npm run dev
   ```
4. Open [http://localhost:5173](http://localhost:5173) and log in with the admin email and password you created in Step 4.

---

## 7. Deploy to Netlify

1. Push your code to a GitHub (or GitLab / Bitbucket) repository.
2. Go to [netlify.com](https://netlify.com), sign in, and click **Add new site → Import an existing project**.
3. Connect your Git provider and select the repository.
4. Netlify should auto-detect the build settings from `netlify.toml`:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - No changes to `netlify.toml` are required.
5. Click **Show advanced** and add the following environment variables under **Site Settings → Environment Variables**:

   | Variable                  | Value                                       |
   |---------------------------|---------------------------------------------|
   | `VITE_SUPABASE_URL`       | Your Supabase project URL                   |
   | `VITE_SUPABASE_ANON_KEY`  | Your Supabase anon public key               |
   | `SUPABASE_URL`            | Same as `VITE_SUPABASE_URL`                 |
   | `SUPABASE_ANON_KEY`       | Same as `VITE_SUPABASE_ANON_KEY`            |
   | `SUPABASE_SERVICE_ROLE_KEY` | Your Supabase **service_role** key (secret) |

   > **Important:** `SUPABASE_SERVICE_ROLE_KEY` is only used by the Netlify serverless function at runtime. It is never included in the browser bundle and must never be committed to version control.
   >
   > `VITE_*` variables are injected at **build time** by Vite via `import.meta.env`. Environment variables set in the Netlify dashboard are automatically available at build time.

6. Click **Deploy site**. Netlify will build and deploy the app automatically.
7. On every subsequent `git push` to the connected branch, Netlify will automatically run `npm run build` and publish the updated `dist` folder.

---

## 8. Verify

After completing the setup, verify the installation:

1. Open the Netlify URL (or `http://localhost:5173` for local dev).
2. You should see the login screen with an **Email** and **Password** field.
3. Log in with the admin email and password you created in Step 4.
4. The Dashboard should load and show the seeded daily stock figures.
5. Navigate to **Users** to create additional FSC, Manager, and Approver accounts.
6. Navigate to **Allocate To FSC** and create an allocation using today's seeded stock.

If the app shows a blank screen or a "Missing environment variable" error, double-check that both `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set correctly in your `.env` file (local) or in the Netlify dashboard (production).

---

## Migrating Existing localStorage Data (Optional)

If you have existing data in the old localStorage version, see `migrate-data.js` in the project root for a migration script. Before running it:

1. Open the old app in a browser, open the developer console, and run:
   ```js
   JSON.stringify(JSON.parse(localStorage.getItem('airtel-distribution-stock-v4')), null, 2)
   ```
2. Copy the output and save it to a file (e.g. `export.json`).
3. **Back up this file** before proceeding.
4. Run: `node migrate-data.js export.json`

The script maps camelCase localStorage field names to snake_case Supabase column names and logs a summary of rows inserted and skipped.
