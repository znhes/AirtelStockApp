# Design Document — Supabase + Netlify Migration

## Overview

The Airtel Distribution Stock app is a Vue 3 + Vite single-page application currently using `localStorage` for persistence and `sessionStorage` for authentication. This migration lifts the persistence layer from the browser to Supabase (PostgreSQL) and replaces the custom djb2 password hashing with Supabase Auth (email + password). The frontend continues to be hosted on Netlify (free tier) with zero changes to the build pipeline or `netlify.toml`.

The guiding principle is **minimal surface-area change**: all existing business logic, computed values, UI templates, and role-based navigation remain intact. Only the _persistence_ and _authentication_ layers change. The `useLedger` composable absorbs every async concern so that the seven UI views require no structural modifications beyond the two explicitly listed (LoginView and UserManagementView).

### High-Level Migration Map

| Before | After |
|---|---|
| `localStorage` reactive state | Supabase PostgreSQL tables |
| djb2 hash + sessionStorage session | Supabase Auth JWT session |
| Synchronous mutations | Async Supabase upsert / update / delete |
| In-memory user list in `state.users` | `profiles` table queried on login |
| Admin creates users in-memory | Netlify serverless function → Supabase Admin API |

---

## Architecture

```mermaid
flowchart TD
    subgraph Browser["Browser (Netlify CDN)"]
        App["App.vue\nonAuthStateChange"]
        Login["LoginView.vue\nsignInWithPassword"]
        UMV["UserManagementView.vue\nfetch profiles"]
        Ledger["useLedger.js\nasync CRUD"]
        SupaClient["src/lib/supabase.js\nsingleton client"]
    end

    subgraph Netlify["Netlify (Functions)"]
        AdminFn["netlify/functions/admin-user.js\nservice role only"]
    end

    subgraph Supabase["Supabase (Free Tier)"]
        Auth["Supabase Auth\nauth.users"]
        DB["PostgreSQL\nprofiles / daily_stocks\nallocations / sales"]
        RLS["Row-Level Security\npolicies"]
    end

    App --> SupaClient
    Login --> SupaClient
    UMV --> SupaClient
    Ledger --> SupaClient
    SupaClient --> Auth
    SupaClient --> DB
    DB --> RLS
    UMV -->|"create / update / delete user"| AdminFn
    AdminFn -->|"service role key\n(server-side only)"| Auth
    AdminFn -->|"insert / update / delete\nprofiles row"| DB
```

### Data Flow on Login

```mermaid
sequenceDiagram
    participant User
    participant LoginView
    participant SupabaseAuth as Supabase Auth
    participant useLedger
    participant SupabaseDB as Supabase DB

    User->>LoginView: enters email + password
    LoginView->>SupabaseAuth: signInWithPassword({ email, password })
    SupabaseAuth-->>LoginView: { session, user }
    LoginView->>useLedger: fetchAll()
    useLedger->>SupabaseDB: SELECT profiles
    useLedger->>SupabaseDB: SELECT daily_stocks
    useLedger->>SupabaseDB: SELECT allocations
    useLedger->>SupabaseDB: SELECT sales
    SupabaseDB-->>useLedger: rows (snake_case)
    useLedger-->>LoginView: isLoading = false
    LoginView-->>User: App shell visible
```

### Session Persistence on Reload

`@supabase/supabase-js` automatically persists the JWT in `localStorage` under its own key. On app mount, `App.vue` calls `supabase.auth.getSession()` once; if a valid session exists the app skips the login screen and calls `useLedger.fetchAll()` directly. The `onAuthStateChange` listener then handles all future session events (token refresh, sign-out, expiry).

---

## Components and Interfaces

### `src/lib/supabase.js` — Singleton Client

```js
// src/lib/supabase.js
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url) throw new Error('Missing environment variable: VITE_SUPABASE_URL');
if (!key) throw new Error('Missing environment variable: VITE_SUPABASE_ANON_KEY');

export const supabase = createClient(url, key);
```

Imported by `useLedger.js`, `LoginView.vue`, and `App.vue`. Never instantiated more than once per page load.

---

### `App.vue` — Auth State Management

**Changes from current version:**
- Import `supabase` from `src/lib/supabase.js`.
- Replace `ledger.isAuthenticated` / `sessionStorage` with a local `isAuthenticated` ref driven by `onAuthStateChange`.
- Call `supabase.auth.getSession()` on `onMounted` to restore existing sessions.
- Wire `logout()` to `supabase.auth.signOut()`.
- Show a full-screen loading overlay while `isLoading.value` is true (initial data fetch).

**Interface (no changes to template nav or role logic):**
```
isAuthenticated: Ref<boolean>      — driven by onAuthStateChange
isLoading: Ref<boolean>            — from useLedger, shown as full-screen spinner
currentUser: ComputedRef<User>     — read from session user_metadata
logout(): void                     — calls supabase.auth.signOut()
```

**Auth state machine:**
```mermaid
stateDiagram-v2
    [*] --> CheckingSession: app mount
    CheckingSession --> LoggedIn: session exists
    CheckingSession --> LoggedOut: no session
    LoggedOut --> LoggedIn: SIGNED_IN event
    LoggedIn --> FetchingData: fetchAll()
    FetchingData --> Ready: success
    FetchingData --> Error: Supabase error
    LoggedIn --> LoggedOut: SIGNED_OUT event
    Error --> Ready: user retries
```

---

### `LoginView.vue` — Email/Password Form

**Changes from current version:**
- Replace `username` input with `email` input (`type="email"`, `autocomplete="email"`).
- Replace `ledger.login()` call with `supabase.auth.signInWithPassword({ email, password })`.
- Display Supabase error message on failure.
- On success, `App.vue`'s `onAuthStateChange` fires `SIGNED_IN` and triggers `fetchAll()`.

**Interface:**
```
email: Ref<string>
password: Ref<string>
error: Ref<string>
isLoading: Ref<boolean>      — disable button during sign-in
submitLogin(): Promise<void>
```

---

### `UserManagementView.vue` — Email Field + Netlify Function Calls

**Changes from current version:**
- Add `email` field to create/edit form (required for create, read-only display for edit).
- Replace `ledger.saveUser()` / `ledger.deleteUser()` with calls to `/.netlify/functions/admin-user`.
- The user list continues to be sourced from `useLedger.state.users` (populated from `profiles` table).
- Show `isLoading` / `error` feedback while async calls are in-flight.

**Netlify function contract:**

```
POST /.netlify/functions/admin-user
Authorization: Bearer <user JWT from supabase session>

Body: { action: 'create' | 'update' | 'delete', payload: { ... } }

Responses:
  200 { user }     — success
  400 { error }    — validation error
  403 { error }    — caller is not Admin
  500 { error }    — Supabase Admin API error
```

**Payload shapes:**
```js
// create
{ action: 'create', payload: { email, password, displayName, role } }

// update
{ action: 'update', payload: { id, displayName, role } }

// delete
{ action: 'delete', payload: { id } }
```

---

### `netlify/functions/admin-user.js` — Serverless Admin Handler

This function is the only place that holds `SUPABASE_SERVICE_ROLE_KEY`. It:
1. Validates the caller's JWT using the anon key (`supabase.auth.getUser(token)`).
2. Checks that the caller's role metadata equals `Admin`.
3. Performs the requested action via `supabaseAdmin.auth.admin.*`.
4. Inserts / updates / deletes the corresponding `profiles` row.

```js
// netlify/functions/admin-user.js (structure)
import { createClient } from '@supabase/supabase-js';

const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);
const supabaseAnon = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

export async function handler(event) {
  // 1. Verify caller JWT
  const token = event.headers.authorization?.replace('Bearer ', '');
  const { data: { user }, error: authError } = await supabaseAnon.auth.getUser(token);
  if (authError || !user) return { statusCode: 401, body: JSON.stringify({ error: 'Unauthorized' }) };

  // 2. Check Admin role
  if (user.user_metadata?.role !== 'Admin') {
    return { statusCode: 403, body: JSON.stringify({ error: 'Forbidden' }) };
  }

  // 3. Dispatch action
  const { action, payload } = JSON.parse(event.body);
  // ... create / update / delete logic
}
```

**Environment variables required on Netlify:**
| Variable | Source |
|---|---|
| `SUPABASE_URL` | Supabase project URL (same as `VITE_SUPABASE_URL`) |
| `SUPABASE_ANON_KEY` | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (Settings → API) |

The service role key is **never** in the browser bundle. It is only accessible at function runtime.

---

### `useLedger.js` — Async Data Layer

**What changes:**
- Remove `localStorage` read/write (`storageKey`, `watch(state, …)`).
- Remove `sessionStorage` auth (`sessionKey`, `savedSession`).
- Remove `hashPassword`, `uid`, `login`, `logout` (auth moved to Auth layer).
- Add `isLoading: ref(false)` and `error: ref('')` reactive state.
- Add `fetchAll()` async function that populates `state` from Supabase.
- Make `saveDailyStock`, `saveAllocation`, `saveSale`, `submitDraft`, `reviewSale`, `deleteDailyStock`, `deleteAllocation`, `deleteSale`, `saveUser`, `deleteUser` async; each calls Supabase then refreshes its local array on success.
- Add snake_case ↔ camelCase mapping layer (see Data Models section).

**What stays the same (no signature changes):**
- All computed values: `fscUsers`, `sortedDailyStocks`, `sortedAllocations`, `approvedSales`, `pendingSales`, `mainClosingAmount`, `mainClosingSim`, `approvedSaleAmount`, `totalShortAmount`, `fscSummary`.
- All pure helpers: `money`, `number`, `getUserName`, `dailyStockTotal`, `allocationTotalBalance`, `allocationTotalSim`, `allocationFor`, `mainClosingForDate`, `previousShort`, `buildSalePayload`, `validateSale`, `formatDateTime`, `exportCsv`.
- All `empty*()` factory functions.

**New exports:**
```js
isLoading: Ref<boolean>
error: Ref<string>
fetchAll(): Promise<void>
```

**Async mutation pattern (consistent across all mutations):**
```js
async function saveDailyStock(form, editingId = '') {
  const validationError = /* existing sync validation */;
  if (validationError) return validationError;

  isLoading.value = true;
  error.value = '';
  try {
    const row = toSnake(form);        // camelCase → snake_case
    const { data, error: err } = await supabase
      .from('daily_stocks')
      .upsert({ ...row, id: editingId || undefined })
      .select()
      .single();
    if (err) throw err;
    await refreshDailyStocks();       // re-fetch the array
    return '';
  } catch (err) {
    error.value = err.message;
    return err.message;
  } finally {
    isLoading.value = false;
  }
}
```

---

## Data Models

### snake_case ↔ camelCase Mapping

All Supabase column names use `snake_case`. All existing UI components and composable logic use `camelCase`. The mapping is handled by two pure utility functions defined at the top of `useLedger.js`.

#### Field Mapping Table

**`daily_stocks`**
| Supabase column | JS camelCase |
|---|---|
| `id` | `id` |
| `date` | `date` |
| `opening_amount` | `openingAmount` |
| `opening_sim` | `openingSim` |
| `flexy` | `flexy` |
| `flexy_claim1` | `flexyClaim1` |
| `flexy_claim2` | `flexyClaim2` |
| `sim` | `sim` |
| `created_by` | `createdBy` |
| `created_at` | `createdAt` |

**`allocations`**
| Supabase column | JS camelCase |
|---|---|
| `id` | `id` |
| `date` | `date` |
| `fsc_id` | `fscId` |
| `opening_balance` | `openingBalance` |
| `opening_sim` | `openingSim` |
| `auto_refill1` | `autoRefill1` |
| `auto_refill2` | `autoRefill2` |
| `auto_refill3` | `autoRefill3` |
| `ec_manual1` | `ecManual1` |
| `ec_manual2` | `ecManual2` |
| `sim` | `sim` |
| `created_by` | `createdBy` |

**`sales`**
| Supabase column | JS camelCase |
|---|---|
| `id` | `id` |
| `date` | `date` |
| `fsc_id` | `fscId` |
| `allocation_id` | `allocationId` |
| `opening_balance` | `openingBalance` |
| `auto_refill1` | `autoRefill1` |
| `auto_refill2` | `autoRefill2` |
| `auto_refill3` | `autoRefill3` |
| `ec_manual1` | `ecManual1` |
| `ec_manual2` | `ecManual2` |
| `sim` | `sim` |
| `opening_sim` | `openingSim` |
| `closing_balance` | `closingBalance` |
| `closing_sim` | `closingSim` |
| `previous_short` | `previousShort` |
| `sale_total` | `saleTotal` |
| `sale_amount` | `saleAmount` |
| `short_amount` | `shortAmount` |
| `remarks` | `remarks` |
| `status` | `status` |
| `submitted_by` | `submittedBy` |
| `submitted_at` | `submittedAt` |
| `reviewed_by` | `reviewedBy` |
| `reviewed_at` | `reviewedAt` |
| `review_note` | `reviewNote` |

**`profiles`**
| Supabase column | JS camelCase |
|---|---|
| `id` | `id` |
| `display_name` | `name` (kept as `name` to match current `user.name` usage) |
| `role` | `role` |

#### Mapping Implementation

```js
// Generic snake_case → camelCase converter
function toCamel(obj) {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()),
      v
    ])
  );
}

// Generic camelCase → snake_case converter
function toSnake(obj) {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
      v
    ])
  );
}

// profiles row needs display_name → name special case
function profileToCamel(row) {
  const { display_name, ...rest } = row;
  return { ...toCamel(rest), name: display_name };
}
```

### Complete SQL Schema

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

### Row-Level Security Policies

```sql
-- ============================================================
-- Enable RLS on all tables
-- ============================================================
ALTER TABLE public.profiles     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_stocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.allocations  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales        ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- Helper: extract role from JWT metadata
-- ============================================================
-- Used inline in policies as:
--   (auth.jwt() ->> 'user_metadata')::jsonb ->> 'role'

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

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The prework analysis classified all 50+ acceptance criteria across the 14 requirements. Infrastructure and documentation criteria (schema creation, RLS policies, Netlify setup, seed data) are classified as SMOKE or INTEGRATION tests. The six properties below capture every criterion classified as PROPERTY after redundancy reflection.

### Property 1: snake_case ↔ camelCase Round-Trip

*For any* object whose keys contain only lowercase letters and underscores, applying `toCamel` and then `toSnake` must produce an object identical to the original.

**Validates: Requirements 8.9**

---

### Property 2: Async Mutation State Transitions

*For any* mutation function in `useLedger` (saveDailyStock, saveAllocation, saveSale, submitDraft, reviewSale, deleteDailyStock, deleteAllocation, deleteSale), when the underlying Supabase call resolves successfully, `isLoading` must be `false` and `error` must be an empty string after the call completes; when the Supabase call rejects, `isLoading` must be `false` and `error` must be a non-empty string containing the rejection message.

**Validates: Requirements 8.1, 8.2, 9.2**

---

### Property 3: CRUD Upsert Round-Trip

*For any* valid form object passed to `saveDailyStock`, `saveAllocation`, or `saveSale` (with a mocked Supabase client that returns the inserted row), the corresponding local state array (`state.dailyStocks`, `state.allocations`, `state.sales`) must contain an entry matching the submitted form data after the call resolves without error.

**Validates: Requirements 8.5, 8.6, 8.7**

---

### Property 4: Delete Constraint Guard

*For any* user whose `id` appears in at least one row in `state.allocations` (as `fscId`) or `state.sales` (as `fscId`), calling `deleteUser` with that user's `id` must return a non-empty error string and must not reduce the length of `state.users`.

**Validates: Requirements 7.4**

---

### Property 5: Role Consistency After User Create/Update

*For any* create or update user operation that completes without error, the `role` value in the `profiles` row returned by the mocked Supabase insert/update and the `role` value passed to the mocked `auth.admin.createUser` / `auth.admin.updateUserById` call must be identical strings.

**Validates: Requirements 10.1, 10.4**

---

### Property 6: State Preservation on Mutation Failure

*For any* existing state (with at least one entry in `state.dailyStocks`, `state.allocations`, or `state.sales`) and any mutation function whose Supabase call is mocked to return an error, the lengths and contents of all three state arrays must be identical before and after the failed mutation call.

**Validates: Requirements 13.3, 9.5**

---

## Error Handling

### Error Classification

| Error class | Source | Handling |
|---|---|---|
| Missing env variable | Startup | Throw immediately; blocks app load with descriptive message |
| Auth error (wrong password) | `signInWithPassword` | Display Supabase error message in LoginView |
| Auth session expired | `onAuthStateChange SIGNED_OUT` | Redirect to login screen, clear state |
| RLS policy violation | Any Supabase query | Surface as `error.value` in the relevant view |
| Network timeout | Any Supabase query | Surface as `error.value`; user can retry without reload |
| Validation error (sync) | `useLedger` mutation | Return error string synchronously (unchanged from current) |
| Netlify function error | `admin-user` fetch | Surface returned `error` body in UserManagementView |
| Delete constraint | `deleteUser` | Check `allocations` + `sales` for FK references before calling admin function |
| Duplicate date constraint | `saveDailyStock` | Caught by Supabase unique constraint; surface as error |

### Error State Pattern

Every async mutation in `useLedger` follows the same try/catch/finally pattern:
1. Run sync validation first (unchanged — returns error string early).
2. Set `isLoading.value = true`, `error.value = ''`.
3. In `catch`, set `error.value = err.message`, return `err.message`.
4. In `finally`, set `isLoading.value = false`.

The UI components already bind to an `error` ref and disable action buttons while `isLoading` is true. No component template changes are needed to expose the async error surface.

### Retry Strategy

All write operations are idempotent (Supabase `upsert` for daily_stocks/allocations, explicit update for sales). The user can safely resubmit a form after a transient network failure without risk of duplicate records. The app does not queue offline writes.

---

## Testing Strategy

### Overview

The migration adds an async layer without changing business logic. Testing focuses on:
1. **Unit tests** for the mapping functions (`toCamel` / `toSnake` / `profileToCamel`) and the sync validation helpers.
2. **Property-based tests** for the universal invariants described below.
3. **Integration tests** (manual or with Supabase local dev) for RLS policies and the Netlify function.

### Property-Based Testing Library

**Library**: [fast-check](https://github.com/dubzzz/fast-check) (JavaScript/TypeScript, Vite-compatible)  
**Configuration**: Minimum 100 runs per property (`{ numRuns: 100 }` passed to `fc.assert`).  
**Tag format**: Each test file includes a comment `// Feature: supabase-netlify-migration, Property N: <property_text>`.

### Unit Test Coverage

- `toCamel` / `toSnake` round-trip on objects with underscore and camelCase keys.
- `profileToCamel` maps `display_name` → `name` correctly.
- `validateSale` rejects invalid closing balances and missing allocations.
- `buildSalePayload` computes `saleTotal` and `shortAmount` correctly for known inputs.
- `saveDailyStock` sync validation: duplicate date check.
- `saveAllocation` sync validation: over-allocation check.
- Error string is returned on Supabase failure (mock Supabase client).

### Integration Test Coverage (manual / Supabase local)

- Admin can create a user via the Netlify function; non-Admin calls return 403.
- RLS: FSC user cannot read another FSC user's sales rows.
- RLS: Manager can insert/update `daily_stocks`; FSC cannot.
- `onAuthStateChange SIGNED_OUT` fires when session is manually revoked in Supabase dashboard.
- `getSession()` on reload restores auth state without re-login.

### Dual Testing Approach

Unit and property tests run locally with `vitest --run`. Integration tests require a live Supabase project (or `supabase start` via Supabase CLI) and are run manually before release.
