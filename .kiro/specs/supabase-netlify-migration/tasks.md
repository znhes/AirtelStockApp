# Implementation Plan: Supabase + Netlify Migration

## Overview

Migrate the Airtel Distribution Stock app from `localStorage`/`sessionStorage` persistence and djb2 client-side auth to Supabase PostgreSQL + Supabase Auth. The migration is surgically scoped: only the persistence and authentication layers change. All business logic, computed values, and UI templates are preserved. Tasks follow the dependency order: package installation → environment plumbing → Supabase client → data layer (useLedger rewrite) → auth layer (App.vue, LoginView) → admin layer (UserManagementView, Netlify function) → documentation → optional migration tooling → property-based tests.

---

## Tasks

- [ ] 1. Install dependencies and scaffold environment files
  - [ ] 1.1 Install `@supabase/supabase-js` package
    - Run `npm install @supabase/supabase-js@^2` and verify it appears in `dependencies` in `package.json`
    - _Requirements: 12.5_

  - [ ] 1.2 Create `.env.example` with placeholder variables
    - Create file at project root containing exactly:
      ```
      VITE_SUPABASE_URL=https://your-project-ref.supabase.co
      VITE_SUPABASE_ANON_KEY=your-anon-key-here
      ```
    - _Requirements: 5.3, 5.6_

  - [ ] 1.3 Update `.gitignore` to exclude `.env` files
    - Add `.env` and `.env.local` lines to `.gitignore` if not already present; confirm `.env.example` is **not** listed (it should be committed)
    - _Requirements: 5.4_

- [ ] 2. Create the Supabase singleton client
  - [ ] 2.1 Create `src/lib/supabase.js`
    - Create the file that imports `createClient` from `@supabase/supabase-js`
    - Read `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from `import.meta.env`
    - Throw a descriptive `Error` for each missing variable before calling `createClient`
    - Export the created client as the named export `supabase`
    - _Requirements: 5.1, 5.2, 5.5, 12.1, 12.2_

- [ ] 3. Rewrite `src/composables/useLedger.js` — async data layer
  - [ ] 3.1 Add mapping utilities and reactive loading/error state
    - At the top of `useLedger.js`, add `toCamel`, `toSnake`, and `profileToCamel` pure functions exactly as specified in the design's "Mapping Implementation" section
    - Add `isLoading = ref(false)` and `error = ref('')` at module level
    - Import `supabase` from `src/lib/supabase.js`
    - Remove the `localStorage` `watch` watcher, the `storageKey`/`sessionKey` constants, the `saved`/`savedSession` initialisation, the `seedState` block, and the `hashPassword`/`uid` functions
    - Change reactive `state` initialisation to `reactive({ users: [], dailyStocks: [], allocations: [], sales: [] })`
    - Remove `currentUserId`, `isAuthenticated`, `login`, and `logout` exports (auth now lives in `App.vue`)
    - Export `isLoading` and `error`
    - _Requirements: 8.1, 8.2, 8.4, 8.9_

  - [ ] 3.2 Implement `fetchAll()` to populate state from Supabase
    - Write `async function fetchAll()` that sets `isLoading = true`, then in parallel (or sequential) `SELECT` queries fetches all rows from `profiles`, `daily_stocks`, `allocations`, and `sales`
    - Map each result set through `profileToCamel` / `toCamel` before storing into `state.users`, `state.dailyStocks`, `state.allocations`, `state.sales`
    - Set `isLoading = false` in `finally`; set `error.value` on any query error
    - Export `fetchAll`
    - _Requirements: 8.3_

  - [ ] 3.3 Rewrite `saveDailyStock` as async
    - Keep the existing duplicate-date sync validation (returns error string early)
    - Wrap the Supabase `upsert` into `daily_stocks` in the standard `isLoading / try / catch / finally` pattern from the design
    - Use `toSnake(form)` to convert the payload; include `created_by: currentUser.value?.id` on insert
    - On success, call a private `refreshDailyStocks()` helper that re-fetches and replaces `state.dailyStocks`
    - _Requirements: 8.4, 8.5_

  - [ ] 3.4 Rewrite `saveAllocation` as async
    - Keep the existing sync validations (no stock, over-amount, over-SIM)
    - Wrap the Supabase `upsert` into `allocations` in the standard pattern
    - Use `toSnake(form)` for payload; include `created_by`
    - On success, call `refreshAllocations()` to re-fetch `state.allocations`
    - _Requirements: 8.4, 8.6_

  - [ ] 3.5 Rewrite `saveSale`, `submitDraft`, and `reviewSale` as async
    - `saveSale`: keep `validateSale` and `buildSalePayload` calls; upsert to `sales` using `toSnake`; on success call `refreshSales()`
    - `submitDraft`: update the row's `status`, `submitted_by`, `submitted_at` columns via Supabase `update`; on success call `refreshSales()`
    - `reviewSale`: update `status`, `reviewed_by`, `reviewed_at`, `review_note` via Supabase `update`; on success call `refreshSales()`
    - All three follow the standard `isLoading / try / catch / finally` pattern
    - _Requirements: 8.4, 8.7_

  - [ ] 3.6 Rewrite `deleteDailyStock`, `deleteAllocation`, and `deleteSale` as async
    - Each function issues a Supabase `DELETE … WHERE id = ?` call and on success removes the row from the corresponding local state array (or calls the matching `refresh*` helper)
    - Follows the standard `isLoading / try / catch / finally` pattern
    - _Requirements: 8.4, 8.8_

  - [ ] 3.7 Rewrite `saveUser` and `deleteUser` as async (Netlify function calls)
    - `saveUser(form, editingId)`: validate required fields synchronously, then `POST /.netlify/functions/admin-user` with `Authorization: Bearer <session token>` and the appropriate `create` or `update` action/payload; on success call `refreshUsers()`
    - `deleteUser(id)`: keep the existing FK constraint check against `state.allocations` and `state.sales` (synchronous); if no constraint violation, call the Netlify function with `action: 'delete'`; on success remove the entry from `state.users`
    - The JWT for the `Authorization` header is obtained from `supabase.auth.getSession()` inside each function
    - _Requirements: 7.1, 7.3, 7.4, 7.6_

  - [ ]* 3.8 Write property test — Property 1: snake_case ↔ camelCase round-trip
    - **Property 1: For any object with snake_case keys, `toCamel` followed by `toSnake` must return an object identical to the original**
    - **Validates: Requirements 8.9**
    - File: `src/composables/__tests__/useLedger.property.test.js`
    - Use `fc.record` with `fc.string()` keys containing only lowercase letters and underscores; assert deep equality

  - [ ]* 3.9 Write property test — Property 2: async mutation state transitions
    - **Property 2: For any mutation function, after a successful mock call `isLoading` is `false` and `error` is `''`; after a failing mock call `isLoading` is `false` and `error` is non-empty**
    - **Validates: Requirements 8.1, 8.2, 9.2**
    - Mock the Supabase client to return either success or a random error message; run all eight mutation functions through the property

  - [ ]* 3.10 Write property test — Property 3: CRUD upsert round-trip
    - **Property 3: For any valid form object passed to `saveDailyStock`, `saveAllocation`, or `saveSale`, the corresponding local state array contains a matching entry after the call resolves without error**
    - **Validates: Requirements 8.5, 8.6, 8.7**
    - Use `fc.record` arbitraries that mirror the form shapes; mock Supabase to echo back the input row

  - [ ]* 3.11 Write property test — Property 4: delete constraint guard
    - **Property 4: For any user whose `id` appears in `state.allocations` or `state.sales` as `fscId`, calling `deleteUser` must return a non-empty error string and must not shorten `state.users`**
    - **Validates: Requirements 7.4**

  - [ ]* 3.12 Write property test — Property 6: state preservation on mutation failure
    - **Property 6: For any existing state with at least one entry and any mutation function mocked to return an error, all three state array lengths and contents are identical before and after the call**
    - **Validates: Requirements 13.3, 9.5**

- [ ] 4. Update `App.vue` — auth state management
  - [ ] 4.1 Replace `sessionStorage` auth with `onAuthStateChange` + `getSession`
    - Import `supabase` from `src/lib/supabase.js` and `fetchAll` from `useLedger`
    - Replace the `isAuthenticated`/`currentUserId` imports from `useLedger` with a local `isAuthenticated = ref(false)` and `currentUser = ref(null)`
    - In `onMounted`, call `supabase.auth.getSession()`: if a session exists, set `isAuthenticated = true`, set `currentUser` from `session.user.user_metadata` (shape: `{ id, name: display_name, role }`), then call `fetchAll()`
    - Register `supabase.auth.onAuthStateChange((event, session) => { … })` to handle `SIGNED_IN` (set `isAuthenticated = true`, populate `currentUser`, call `fetchAll()`) and `SIGNED_OUT` (set `isAuthenticated = false`, reset `currentUser`, reset `activeView` to `'dashboard'`)
    - Wire `logout()` to `supabase.auth.signOut()` (the `SIGNED_OUT` event will clean up state automatically)
    - _Requirements: 6.4, 6.5, 6.6, 6.7_

  - [ ] 4.2 Add full-screen loading overlay to `App.vue` template
    - Import `isLoading` from `useLedger`
    - Add a `<div v-if="isLoading" class="loading-overlay">` element containing a visible spinner or "Loading…" message, positioned above the app shell via inline style or existing CSS class
    - The overlay must appear while `isLoading` is `true` and disappear when it becomes `false`
    - Pass `currentUser` into `useLedger` so `currentUser.value.id` is available for `created_by` field writes (or expose it via a setter on the composable)
    - _Requirements: 9.1_

- [ ] 5. Update `src/components/LoginView.vue` — email/password form
  - [ ] 5.1 Replace username field with email field and wire to `signInWithPassword`
    - Import `supabase` from `src/lib/supabase.js` (remove `useLedger` import)
    - Replace `<input type="text" autocomplete="username">` with `<input type="email" autocomplete="email">` bound to `email` ref
    - Write `async function submitLogin()` that calls `supabase.auth.signInWithPassword({ email: email.value, password: password.value })`
    - On error, set `error.value = data.error.message`
    - On success, do nothing — `App.vue`'s `onAuthStateChange` SIGNED_IN handler takes over
    - Add `isLoading` ref and disable the Login button while in flight
    - _Requirements: 6.1, 6.2, 6.3_

- [ ] 6. Update `src/components/UserManagementView.vue` — email field + Netlify calls
  - [ ] 6.1 Add email field to the create/edit form and wire async save/delete
    - Add `email` to the reactive `form` object (`{ name: '', email: '', role: 'FSC' }`)
    - In the template, add an `<input type="email" required>` for create mode; display the email as read-only text in edit mode (email cannot be changed via this UI)
    - Change `saveUser()` and `removeUser()` to `async` and `await` the updated `ledger.saveUser` / `ledger.deleteUser` calls
    - Add a local `isLoading = ref(false)` tied to the async calls; disable the submit button and show a spinner while in flight
    - Display `error.value` (from `useLedger`) and any response errors in the existing `error-text` paragraph
    - In `editUser(user)`, populate `form.email` from `user.email` (which will be present after the `profiles` + auth fetch)
    - _Requirements: 7.2, 7.5, 9.3, 9.4_

- [ ] 7. Create `netlify/functions/admin-user.js` — serverless admin handler
  - [ ] 7.1 Scaffold the Netlify function with JWT verification and role guard
    - Create file `netlify/functions/admin-user.js`
    - Import `createClient` from `@supabase/supabase-js`
    - Create `supabaseAdmin` using `process.env.SUPABASE_URL` + `process.env.SUPABASE_SERVICE_ROLE_KEY`
    - Create `supabaseAnon` using `process.env.SUPABASE_URL` + `process.env.SUPABASE_ANON_KEY`
    - Export `async function handler(event)` that:
      1. Extracts the Bearer token from `event.headers.authorization`
      2. Calls `supabaseAnon.auth.getUser(token)` — returns 401 if missing/invalid
      3. Checks `user.user_metadata?.role === 'Admin'` — returns 403 if not Admin
      4. Parses `{ action, payload }` from `JSON.parse(event.body)`
    - _Requirements: 7.6, 10.4_

  - [ ] 7.2 Implement `create`, `update`, and `delete` action handlers in the Netlify function
    - **`create`**: call `supabaseAdmin.auth.admin.createUser({ email, password, user_metadata: { role }, email_confirm: true })`, then insert a row into `profiles` (`id: authUser.id, display_name: displayName, role`); rollback (delete auth user) if profile insert fails; return `{ user }` on success
    - **`update`**: call `supabaseAdmin.auth.admin.updateUserById(id, { user_metadata: { role } })` and `supabaseAdmin.from('profiles').update({ display_name, role }).eq('id', id)`; return `{ user }` on success
    - **`delete`**: call `supabaseAdmin.auth.admin.deleteUser(id)` and `supabaseAdmin.from('profiles').delete().eq('id', id)` (cascade handles this but be explicit); return `{ success: true }` on success
    - Return appropriate HTTP status codes: 200 success, 400 validation, 403 forbidden, 500 Supabase errors
    - _Requirements: 7.1, 7.3, 7.4, 10.4_

  - [ ]* 7.3 Write property test — Property 5: role consistency after create/update
    - **Property 5: For any create or update operation completing without error, the `role` passed to `auth.admin.createUser`/`updateUserById` and the `role` in the `profiles` upsert must be identical strings**
    - **Validates: Requirements 10.1, 10.4**
    - File: `netlify/functions/__tests__/admin-user.property.test.js`
    - Mock both `supabaseAdmin.auth.admin` and `supabaseAdmin.from` to capture call arguments; use `fc.constantFrom('Admin', 'Manager', 'Approver', 'FSC')` as the role arbitrary

- [ ] 8. Create `SUPABASE_SETUP.md` — step-by-step setup guide
  - [ ] 8.1 Write the complete Supabase + Netlify setup guide
    - Create `SUPABASE_SETUP.md` at the project root covering all of the following sections, in order:
      1. **Create Supabase project** — sign up at supabase.com, create new project, note Project URL and anon key from Settings → API _(Req 1.1, 1.2)_
      2. **Run schema SQL** — paste and execute the full `CREATE TABLE` SQL for `profiles`, `daily_stocks`, `allocations`, `sales` from the design document _(Req 1.3, 2.1–2.6)_
      3. **Enable RLS and apply policies** — paste and execute all `ALTER TABLE … ENABLE ROW LEVEL SECURITY` and `CREATE POLICY` statements _(Req 1.4, 1.5, 3.1–3.10)_
      4. **Create the admin user** — via Supabase Auth dashboard: Authentication → Users → "Invite user"; enter the admin email and set a strong password _(Req 11.3, 11.5)_
      5. **Run seed SQL** — insert the admin `profiles` row (substituting the real UUID), one `daily_stocks` row, and one `allocations` row matching the old `seedState` values _(Req 1.6, 11.1, 11.2)_
      6. **Local development** — copy `.env.example` to `.env`, fill in URL and anon key, run `npm run dev` _(Req 5.3, 5.6)_
      7. **Deploy to Netlify** — import the Git repo, set build command `npm run build` and publish directory `dist`; add env vars `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` _(Req 4.1, 4.2, 4.3, 4.5)_
      8. **Verify** — list the expected result when the admin logs in for the first time _(Req 1.7, 11.4)_
    - _Requirements: 1.1–1.7, 4.1–4.5, 5.3–5.6, 11.1–11.5_

- [ ] 9. Create `migrate-data.js` — optional localStorage migration script
  - [ ] 9.1 Write the Node.js migration script
    - Create `migrate-data.js` at the project root
    - The script reads a JSON file path from `process.argv[2]` (the exported localStorage JSON)
    - For each `dailyStocks` entry, map camelCase → snake_case and insert via `supabaseAdmin.from('daily_stocks').insert()`
    - For each `allocations` entry, map camelCase → snake_case and insert via `supabaseAdmin.from('allocations').insert()`; skip rows whose `fsc_id` does not exist in `profiles`
    - For each `sales` entry, map camelCase → snake_case and insert via `supabaseAdmin.from('sales').insert()`; skip rows whose `fsc_id` does not exist in `profiles`
    - Uses `process.env.SUPABASE_URL` and `process.env.SUPABASE_SERVICE_ROLE_KEY` (read from `.env` via `dotenv`)
    - Logs a summary: rows attempted, rows inserted, rows skipped
    - Add `dotenv` as a `devDependency` in `package.json`
    - _Requirements: 14.1–14.5_

- [ ] 10. Add `vitest` and `fast-check`, configure test runner
  - [ ] 10.1 Install vitest and fast-check dev dependencies
    - Run `npm install --save-dev vitest@^1 @vitest/coverage-v8@^1 fast-check@^3`
    - Update `vite.config.js` to add `test: { environment: 'node', globals: true }` inside `defineConfig`
    - Add `"test": "vitest --run"` and `"test:watch": "vitest"` scripts to `package.json`
    - _Requirements: Design — Testing Strategy_

  - [ ] 10.2 Create unit tests for mapping functions and sync validators
    - Create `src/composables/__tests__/useLedger.unit.test.js`
    - Test `toCamel` converts `fsc_id` → `fscId`, `opening_balance` → `openingBalance`, etc.
    - Test `toSnake` converts `fscId` → `fsc_id`, `openingBalance` → `opening_balance`, etc.
    - Test `profileToCamel` maps `display_name` → `name` (not `displayName`)
    - Test `validateSale` rejects closing balance greater than allocation total and missing allocation
    - Test `buildSalePayload` computes `saleTotal` and `shortAmount` correctly for known inputs
    - _Requirements: 8.9_

- [ ] 11. Final checkpoint
  - Ensure `npm test` (vitest --run) passes with zero failures
  - Ensure `npm run build` produces a clean `dist` folder with no TypeScript/Vite errors
  - Verify `.env` is not committed (run `git status` and confirm it is ignored)
  - Ask the user if questions arise before proceeding to deployment

---

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP; the app will function without property-based tests
- Each task references specific requirements from `requirements.md` for traceability
- Task 3 (useLedger rewrite) is the highest-risk task — it changes the only shared data layer; the refresh helpers (`refreshDailyStocks`, `refreshAllocations`, `refreshSales`, `refreshUsers`) are the key pattern that keeps local state in sync with Supabase after every mutation
- The `currentUser` object shape that `App.vue` passes to the rest of the app must be `{ id, name, role }` — `id` from `session.user.id`, `name` from `profiles.display_name`, `role` from `session.user.user_metadata.role`
- The Netlify function requires `SUPABASE_SERVICE_ROLE_KEY` set in the Netlify dashboard; it is **never** in the browser bundle and **never** in `.env.example`
- All write operations are idempotent (Supabase `upsert` for dailyStocks/allocations); users can safely retry after a transient network failure
- The existing `netlify.toml` requires no changes (Req 4.3)

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "1.2", "1.3"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["3.1", "10.1"] },
    { "id": 3, "tasks": ["3.2", "3.3", "3.4", "3.5", "3.6", "3.7"] },
    { "id": 4, "tasks": ["3.8", "3.9", "3.10", "3.11", "3.12", "4.1", "5.1", "7.1", "10.2"] },
    { "id": 5, "tasks": ["4.2", "6.1", "7.2", "8.1", "9.1"] },
    { "id": 6, "tasks": ["7.3"] }
  ]
}
```
