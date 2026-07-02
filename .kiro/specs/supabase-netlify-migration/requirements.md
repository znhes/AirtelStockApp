# Requirements Document

## Introduction

This feature migrates the Airtel Distribution Stock app from a single-device, localStorage-based Vue 3 SPA to a multi-device cloud application. The static Vue 3 + Vite frontend continues to be hosted on Netlify (free tier). All application state — currently stored in a single `useLedger.js` composable using Vue `reactive()` persisted to localStorage — is moved to a Supabase PostgreSQL database (free tier). The custom client-side djb2 password hashing is replaced with Supabase Auth (email + password). All four roles (Admin, Manager, Approver, FSC) and the four core data entities (users, dailyStocks, allocations, sales) are preserved. All existing business logic and UI remain intact; only the persistence and authentication layers change.

The migration also provides the administrator with step-by-step setup instructions so a person with no prior Supabase or Netlify knowledge can stand up the backend from scratch.

---

## Glossary

- **Supabase**: An open-source Firebase alternative that provides a hosted PostgreSQL database, authentication, and auto-generated REST/realtime APIs.
- **Supabase Auth**: The Supabase authentication sub-system. Manages sign-up, sign-in, sessions, and JWT tokens. Each authenticated user has a UUID in `auth.users`.
- **Supabase Client**: The `@supabase/supabase-js` JavaScript library used in the Vue app to communicate with Supabase.
- **Netlify**: A static-site hosting platform with built-in CI/CD from Git. Free tier supports unlimited personal projects.
- **RLS (Row-Level Security)**: PostgreSQL feature used in Supabase to restrict which rows a given database user (role) can read or write.
- **profiles**: A public Supabase table that extends `auth.users` with application-level metadata: `display_name` and `role`.
- **daily_stocks**: Supabase table storing manager daily stock entries (formerly `state.dailyStocks`).
- **allocations**: Supabase table storing manager-to-FSC stock allocations (formerly `state.allocations`).
- **sales**: Supabase table storing FSC sale reports with draft/pending/approved/rejected workflow (formerly `state.sales`).
- **Role**: One of four application-level values: `Admin`, `Manager`, `Approver`, `FSC`. Stored in `profiles.role` and in the Supabase Auth user metadata `raw_user_meta_data`.
- **App_Role**: The application-level role string read from `auth.users.raw_user_meta_data ->> 'role'` inside RLS policies.
- **Environment Variable**: A build-time or runtime secret injected via a `.env` file locally and via Netlify's environment variable settings in production. Never committed to version control.
- **VITE_SUPABASE_URL**: Environment variable holding the Supabase project URL.
- **VITE_SUPABASE_ANON_KEY**: Environment variable holding the Supabase public anon key.
- **Seed Data**: Initial rows inserted into Supabase tables so the app is usable immediately after setup.
- **useLedger**: The existing Vue 3 composable that currently contains all state, computed values, and mutation logic. After migration it will call Supabase instead of mutating localStorage.
- **useSupabase**: A new composable wrapping the Supabase client singleton.
- **Loading State**: A boolean reactive flag exposed from `useLedger` indicating that an async Supabase call is in progress.
- **Session**: The Supabase Auth session object, containing an access token and user information. Persisted by `@supabase/supabase-js` in localStorage automatically.

---

## Requirements

### Requirement 1: Supabase Project Setup

**User Story:** As an administrator setting up the app for the first time, I want clear step-by-step instructions to create and configure a Supabase project, so that I can set up the backend without prior Supabase knowledge.

#### Acceptance Criteria

1. THE Setup_Guide SHALL document the steps to create a free Supabase account at supabase.com and create a new project.
2. THE Setup_Guide SHALL document how to locate the Project URL and the `anon` public key from the Supabase dashboard API settings page.
3. THE Setup_Guide SHALL provide the complete SQL to create all four application tables (`profiles`, `daily_stocks`, `allocations`, `sales`) with correct column names, types, primary keys, and foreign keys.
4. THE Setup_Guide SHALL provide the complete SQL to enable Row-Level Security on every table.
5. THE Setup_Guide SHALL provide the complete SQL for all RLS policies required by the application.
6. THE Setup_Guide SHALL provide the complete SQL seed script to insert the initial admin user's profile row and the demo daily stock and allocation rows.
7. WHEN the administrator runs all provided SQL scripts in the Supabase SQL Editor, THE Database SHALL be fully functional and ready for the app to connect.

---

### Requirement 2: Database Schema

**User Story:** As a developer migrating the data layer, I want a well-defined PostgreSQL schema that mirrors the existing localStorage data structures, so that all business logic can be re-implemented against it without data loss.

#### Acceptance Criteria

1. THE Database SHALL contain a `profiles` table with columns: `id` (UUID, primary key, references `auth.users`), `display_name` (text, not null), `role` (text, not null, one of `Admin|Manager|Approver|FSC`).
2. THE Database SHALL contain a `daily_stocks` table with columns: `id` (UUID, primary key, default `gen_random_uuid()`), `date` (date, not null), `opening_amount` (numeric, not null, default 0), `opening_sim` (integer, not null, default 0), `flexy` (numeric, not null, default 0), `flexy_claim1` (numeric, not null, default 0), `flexy_claim2` (numeric, not null, default 0), `sim` (integer, not null, default 0), `created_at` (timestamptz, default now()), `created_by` (UUID, references `auth.users`).
3. THE Database SHALL contain an `allocations` table with columns: `id` (UUID, primary key, default `gen_random_uuid()`), `date` (date, not null), `fsc_id` (UUID, not null, references `profiles`), `opening_balance` (numeric, not null, default 0), `opening_sim` (integer, not null, default 0), `auto_refill1` (numeric, not null, default 0), `auto_refill2` (numeric, not null, default 0), `auto_refill3` (numeric, not null, default 0), `ec_manual1` (numeric, not null, default 0), `ec_manual2` (numeric, not null, default 0), `sim` (integer, not null, default 0), `created_at` (timestamptz, default now()), `created_by` (UUID, references `auth.users`).
4. THE Database SHALL contain a `sales` table with columns: `id` (UUID, primary key, default `gen_random_uuid()`), `date` (date, not null), `fsc_id` (UUID, not null, references `profiles`), `allocation_id` (UUID, references `allocations`), `opening_balance` (numeric, default 0), `auto_refill1` (numeric, default 0), `auto_refill2` (numeric, default 0), `auto_refill3` (numeric, default 0), `ec_manual1` (numeric, default 0), `ec_manual2` (numeric, default 0), `sim` (integer, default 0), `opening_sim` (integer, default 0), `closing_balance` (numeric, not null, default 0), `closing_sim` (integer, not null, default 0), `previous_short` (numeric, default 0), `sale_total` (numeric, default 0), `sale_amount` (numeric, not null, default 0), `short_amount` (numeric, default 0), `remarks` (text, default ''), `status` (text, not null, default 'Draft'), `submitted_by` (UUID, references `auth.users`), `submitted_at` (timestamptz), `reviewed_by` (UUID, references `auth.users`), `reviewed_at` (timestamptz), `review_note` (text, default ''), `created_at` (timestamptz, default now()), `created_by` (UUID, references `auth.users`).
5. THE Database SHALL enforce a unique constraint on `daily_stocks(date)`.
6. THE Database SHALL enforce a unique constraint on `allocations(date, fsc_id)`.

---

### Requirement 3: Row-Level Security Policies

**User Story:** As a system administrator, I want RLS policies that enforce the same access rules as the current role checks in the UI, so that no user can read or write data they are not authorized to access even if they bypass the frontend.

#### Acceptance Criteria

1. THE RLS_Policy for `profiles` (SELECT) SHALL allow any authenticated user to read all profile rows.
2. THE RLS_Policy for `profiles` (INSERT/UPDATE) SHALL allow only users whose `auth.users.raw_user_meta_data ->> 'role'` equals `Admin` to insert or update profile rows.
3. THE RLS_Policy for `daily_stocks` (SELECT) SHALL allow any authenticated user to read all rows.
4. THE RLS_Policy for `daily_stocks` (INSERT/UPDATE/DELETE) SHALL allow only users whose role metadata equals `Admin` or `Manager`.
5. THE RLS_Policy for `allocations` (SELECT) SHALL allow any authenticated user to read all rows.
6. THE RLS_Policy for `allocations` (INSERT/UPDATE/DELETE) SHALL allow only users whose role metadata equals `Admin` or `Manager`.
7. THE RLS_Policy for `sales` (SELECT) SHALL allow `Admin`, `Manager`, and `Approver` users to read all rows; SHALL allow `FSC` users to read only rows where `fsc_id` matches their own `auth.uid()`.
8. THE RLS_Policy for `sales` (INSERT) SHALL allow `FSC`, `Manager`, and `Admin` users to insert rows.
9. THE RLS_Policy for `sales` (UPDATE) SHALL allow the sale owner (`fsc_id = auth.uid()` or role is `Admin`/`Manager`) to update `Draft` status rows; SHALL allow `Approver`, `Admin`, and `Manager` users to update `Pending` status rows (for approve/reject).
10. THE RLS_Policy for `sales` (DELETE) SHALL allow only the sale owner or `Admin` users to delete `Draft` rows.

---

### Requirement 4: Netlify Hosting Setup

**User Story:** As an administrator deploying the app, I want step-by-step instructions to connect the Git repository to Netlify and configure environment variables, so that the app builds and deploys automatically on every push.

#### Acceptance Criteria

1. THE Setup_Guide SHALL document how to import the Git repository into Netlify and configure build command (`npm run build`) and publish directory (`dist`).
2. THE Setup_Guide SHALL document how to add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables in the Netlify dashboard under Site Settings → Environment Variables.
3. THE Setup_Guide SHALL note that the existing `netlify.toml` already contains the correct build command, publish directory, and SPA redirect rule, so no changes to `netlify.toml` are required.
4. WHEN the administrator pushes a commit to the connected Git branch, THE Netlify_Build SHALL automatically run `npm run build` and publish the `dist` folder.
5. THE Setup_Guide SHALL document that environment variables set in the Netlify dashboard are automatically injected at build time by Vite via `import.meta.env`.

---

### Requirement 5: Environment Variable Handling

**User Story:** As a developer, I want a consistent and secure way to supply Supabase credentials to both the local development environment and the Netlify production build, so that secrets are never hard-coded in source files.

#### Acceptance Criteria

1. THE App SHALL read the Supabase project URL exclusively from `import.meta.env.VITE_SUPABASE_URL`.
2. THE App SHALL read the Supabase anon key exclusively from `import.meta.env.VITE_SUPABASE_ANON_KEY`.
3. THE Setup_Guide SHALL provide a `.env.example` file template with placeholder values for both variables.
4. THE `.gitignore` file SHALL list `.env` and `.env.local` to prevent credential files from being committed.
5. IF either environment variable is absent at build time, THEN THE App SHALL throw a descriptive error during startup identifying which variable is missing.
6. THE Setup_Guide SHALL instruct the developer to copy `.env.example` to `.env` and fill in their own Supabase credentials for local development.

---

### Requirement 6: Supabase Auth — Authentication Migration

**User Story:** As a user, I want to log in with my email address and password through Supabase Auth, so that my session is securely managed across devices without storing passwords in the browser.

#### Acceptance Criteria

1. THE LoginView SHALL immediately render an email/password form (replacing the username/password form) and call `supabase.auth.signInWithPassword({ email, password })` on submission.
2. WHEN `signInWithPassword` succeeds, THE App SHALL read the authenticated user's role from the session's `user.user_metadata.role` field and update the reactive `currentUser` state.
3. WHEN `signInWithPassword` returns an error, THE LoginView SHALL display the error message returned by Supabase Auth.
4. THE App SHALL call `supabase.auth.signOut()` when the user clicks Logout, then clear reactive auth state.
5. WHEN the app initialises, THE App SHALL call `supabase.auth.getSession()` to restore an existing session without requiring the user to log in again.
6. WHEN the Supabase Auth session expires or is revoked, THE App SHALL detect the `SIGNED_OUT` event via `supabase.auth.onAuthStateChange` and redirect the user to the login screen.
7. THE App SHALL use the Supabase `onAuthStateChange` listener (registered once on startup) as the single source of truth for authentication state, replacing the current `sessionStorage` mechanism.

---

### Requirement 7: User Management Migration

**User Story:** As an Admin, I want to create and manage application users through the existing User Management UI, so that I can invite colleagues to use the app across devices.

#### Acceptance Criteria

1. WHEN an Admin creates a new user via `UserManagementView`, THE App SHALL call `supabase.auth.admin.createUser({ email, password, user_metadata: { role } })` to create the Auth user, then insert a row into `profiles` with the returned UUID, display name, and role.
2. THE `UserManagementView` SHALL replace the username field with an email field, as Supabase Auth uses email as the login identifier.
3. WHEN an Admin updates a user's display name or role, THE App SHALL update the `profiles` row and call `supabase.auth.admin.updateUserById` to sync `raw_user_meta_data`.
4. WHEN an Admin deletes a user, THE App SHALL enforce the existing constraint (cannot delete a user with linked allocations or sales) before calling `supabase.auth.admin.deleteUser`.
5. THE App SHALL load the user list by querying the `profiles` table (`SELECT id, display_name, role FROM profiles`) so that all UI references to user names continue to work.
6. IF the `supabase.auth.admin` methods are unavailable from the browser (they require the service role key), THEN THE App SHALL implement user creation via a Netlify serverless function that holds the Supabase service role key server-side and is never exposed to the client.

---

### Requirement 8: Data Layer Migration — useLedger Composable

**User Story:** As a developer, I want the `useLedger` composable to fetch and mutate data via Supabase queries instead of directly modifying `reactive()` state, so that all data is persisted to the cloud database and visible to all users on all devices.

#### Acceptance Criteria

1. THE `useLedger` composable SHALL expose an `isLoading` reactive boolean that is `true` while any Supabase query is in progress and `false` otherwise.
2. THE `useLedger` composable SHALL expose an `error` reactive string that stores the latest Supabase error message, or an empty string when no error exists.
3. WHEN the app mounts or a user logs in, THE `useLedger` composable SHALL fetch all rows from `profiles`, `daily_stocks`, `allocations`, and `sales` and populate the local reactive state arrays.
4. THE `useLedger` composable SHALL replace the `watch(state, …localStorage.setItem)` watcher with Supabase insert/update/delete calls in each mutation function.
5. WHEN `saveDailyStock` is called, THE `useLedger` composable SHALL upsert the row into `daily_stocks` using Supabase and refresh the local `state.dailyStocks` array on success.
6. WHEN `saveAllocation` is called, THE `useLedger` composable SHALL upsert the row into `allocations` using Supabase and refresh the local `state.allocations` array on success.
7. WHEN `saveSale`, `submitDraft`, or `reviewSale` is called, THE `useLedger` composable SHALL upsert or update the row in `sales` using Supabase and refresh the local `state.sales` array on success.
8. WHEN `deleteDailyStock`, `deleteAllocation`, or `deleteSale` is called explicitly by the application, THE `useLedger` composable SHALL issue a Supabase DELETE query and remove the row from the local state array on success; no DELETE query SHALL execute outside of these explicit function calls.
9. THE `useLedger` composable SHALL map snake_case Supabase column names to the camelCase property names used by the existing UI components (e.g., `fsc_id` → `fscId`, `opening_balance` → `openingBalance`).
10. THE `useLedger` composable SHALL continue to export all existing computed values and helper functions (`money`, `getUserName`, `allocationTotalBalance`, etc.) without changes to their signatures.

---

### Requirement 9: Loading and Error State Handling

**User Story:** As a user, I want the app to display a loading indicator while data is being fetched and a clear error message when a request fails, so that I am never left with a blank or stale screen.

#### Acceptance Criteria

1. THE App SHALL display a full-screen loading spinner (or equivalent indicator) while `isLoading` is `true` during the initial data fetch after login.
2. WHEN a Supabase query returns an error, THE App SHALL set `isLoading` to `false` immediately and present the error message to the user in a visible UI element (replacing the loading indicator with the error message).
3. THE App SHALL disable save/submit/delete action buttons while `isLoading` is `true` to prevent duplicate submissions.
4. WHEN a mutation (insert/update/delete) fails, THE App SHALL display the Supabase error message in the same `error-text` element already used for validation errors in each view.
5. THE App SHALL NOT require a full page reload to recover from a transient network error; the user SHALL be able to retry the action.

---

### Requirement 10: Role Management

**User Story:** As a developer, I want roles stored in Supabase in a way that both the UI and RLS policies can read them consistently, so that access control is enforced at the database layer and not only in the frontend.

#### Acceptance Criteria

1. THE App SHALL store the role string (`Admin`, `Manager`, `Approver`, `FSC`) in two places: `auth.users.raw_user_meta_data` (for RLS policies) and `profiles.role` (for UI display and queries).
2. WHEN a user logs in, THE App SHALL read the role from `session.user.user_metadata.role` and make it available as `currentUser.value.role` throughout the existing UI components without changes to those components.
3. THE `visibleNav` computed in `App.vue` SHALL continue to filter navigation items using `currentUser.value.role` without modification.
4. WHEN an Admin creates or updates a user's role, THE App SHALL update both `profiles.role` and `auth.users.raw_user_meta_data.role` atomically (or in sequence with rollback on failure) to keep them in sync.
5. IF `profiles.role` and `raw_user_meta_data.role` become out of sync for any user, THEN THE RLS_Policy SHALL use `raw_user_meta_data.role` as the authoritative value for access decisions.

---

### Requirement 11: Initial Data Seeding

**User Story:** As an administrator running the app for the first time, I want the database to contain an admin account and demo data so that I can verify the setup works immediately.

#### Acceptance Criteria

1. THE Setup_Guide SHALL provide SQL to insert a seed `profiles` row for the initial admin user after that user has been created via Supabase Auth.
2. THE Setup_Guide SHALL provide a seed SQL script that inserts one `daily_stocks` row and one `allocations` row for today's date with the same values used in the current `seedState` in `useLedger.js`.
3. THE Setup_Guide SHALL instruct the administrator to create the Admin auth user first (via Supabase Auth dashboard or the app's User Management screen) before running the seed SQL, because the `profiles.id` must reference a valid `auth.users` UUID.
4. WHEN a new Supabase project is set up following the guide, THE App SHALL be fully functional with the seeded admin user able to log in and see dashboard data immediately.
5. THE Setup_Guide SHALL note that the `seedState` admin password from `useLedger.js` does NOT apply — the admin must set a real email and password when creating the Supabase Auth user.

---

### Requirement 12: Supabase Client Initialisation

**User Story:** As a developer, I want a single, shared Supabase client instance used across all composables and components, so that auth state and in-flight requests are managed consistently.

#### Acceptance Criteria

1. THE App SHALL create a new file `src/lib/supabase.js` that exports a single Supabase client created with `createClient(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)`.
2. THE Supabase_Client SHALL be a module-level singleton (created once, imported everywhere).
3. THE `useLedger` composable SHALL import the Supabase client from `src/lib/supabase.js`.
4. THE `LoginView` and `App.vue` SHALL import the Supabase client from `src/lib/supabase.js` for auth calls.
5. THE `@supabase/supabase-js` package SHALL be added to `dependencies` in `package.json`.

---

### Requirement 13: Offline and Connectivity Handling

**User Story:** As a user in an area with intermittent connectivity, I want the app to inform me when I am offline rather than silently failing, so that I know my data has not been saved.

#### Acceptance Criteria

1. WHEN a Supabase query fails due to a network error, THE App SHALL display an inline error message stating that the request failed and prompting the user to check their connection and retry.
2. THE App SHALL NOT attempt to silently queue offline writes or sync later; all write operations SHALL require an active connection.
3. THE App SHALL retain the last successfully fetched data in reactive state so that the UI remains readable (read-only) while offline.

---

### Requirement 14: Migration of Existing localStorage Data (Optional Rollover)

**User Story:** As a current user of the localStorage version, I want guidance on how to carry over existing data to Supabase, so that historical records are not lost during the migration.

#### Acceptance Criteria

1. THE Setup_Guide SHALL document a manual data-export procedure: the user opens the browser console on the existing app, runs `JSON.parse(localStorage.getItem('airtel-distribution-stock-v4'))`, and copies the JSON output.
2. THE Setup_Guide SHALL provide a Node.js migration script template that reads the exported JSON and inserts records into Supabase using the service role key.
3. THE Setup_Guide SHALL note that the migration script is a one-time operation and must be run before switching to the cloud version.
4. WHEN the migration script runs, THE Script SHALL map camelCase localStorage field names to the snake_case Supabase column names defined in Requirement 2.
5. THE Setup_Guide SHALL warn the administrator to back up the localStorage JSON before running the migration in case of errors.
