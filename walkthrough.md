# Security Summary

This document summarizes the security, data-integrity, and correctness upgrades implemented across the **Smart Inventory & Sales Management System (ApexInventory)**.

> **Live Database Safety Guarantee:** No schema changes, RLS updates, test writes, deletes, resets, or deployments were executed against the live production Supabase project (`kfrouccjwbyvyxlromgz`). The existing customer record (`customers.id = 1`) was preserved intact. All database schema, constraint, and RLS hardening changes are delivered in a reviewed, versioned migration file (`database/migrations/001_security_integrity_and_atomic_sales.sql`) for isolated dev/staging testing first.

## Key Security & Integrity Improvements

1. **Real Supabase Authentication & Fail-Closed Server Verification**
   - Replaced local password-length checks, auto-created demo administrators, and local-storage session spoofing with real **Supabase Auth** (`signInWithPassword`, `signOut`, `getSession`, `onAuthStateChange`, `resetPasswordForEmail`, and `updateUser`).
   - Added server-side session verification on `/api/auth/me`, `/api/sales`, `/api/forecast/insights`, and `/api/admin/users*` via Supabase Auth (`/auth/v1/user`) and cryptographic claim validation (`iss`, `aud`, `exp`, `nbf`, rejecting `alg: none`).
   - Server verification fails closed (`401` on invalid, expired, deleted, or suspended accounts; `503 AUTH_NOT_CONFIGURED` / `503 AUTH_UNAVAILABLE` if auth configuration is missing or Supabase Auth is unreachable).

2. **Server-Controlled Role Authority & Verified Role Display**
   - Replaced silent `'staff'` fallback across `server/auth.ts`, `AuthContext.tsx`, `TopNavbar.tsx`, `Sidebar.tsx`, `Dashboard.tsx`, `Login.tsx`, and `public.current_app_role()` with fail-closed role verification supporting `'owner' | 'admin' | 'staff' | null`.
   - Server role derivation reads exclusively from trusted server-controlled sources tied to the authenticated Supabase user ID: `OWNER_USER_IDS`, `public.user_roles`, Supabase Auth `app_metadata.role`, `ADMIN_USER_IDS`, or verified emails on `ADMIN_EMAILS`. Editable `user_metadata`, `localStorage`, URL parameters, and local Staff Directory rows are strictly ignored.
   - Accounts without an explicit role assignment receive `role: null`, display **"Role not configured"** in the UI, and are denied both privileged actions and operational POS/API actions (`403 ROLE_NOT_CONFIGURED`).
   - Protected `/api/admin/users`, `/api/admin/users/invite`, and `/api/admin/users/:id` require both authenticated session (`requireAuth`) and verified Owner/Admin role (`requireAdmin`), block self-deactivation and self-role-changes, and restrict `'owner'` role assignment exclusively to a verified `owner`.
   - Kept the **"Staff Directory"** navigation/page title clearly separate from the signed-in user's verified role badge and retained the local-directory warning notice when `SUPABASE_SERVICE_ROLE_KEY` is unset.

3. **Default-Deny Database Security Migration (Prepared for Dev/Staging)**
   - Read-only baseline inspection of live Supabase (`kfrouccjwbyvyxlromgz`) confirmed that all six private tables (`categories`, `suppliers`, `customers`, `products`, `sales`, `stock_movements`) currently permit anonymous reads via `USING (true)` policies, while `user_roles`, `sale_items`, and `business_settings` do not yet exist.
   - `database/migrations/001_security_integrity_and_atomic_sales.sql` adds `public.user_roles` (with `SELECT` only for `authenticated` and zero `INSERT/UPDATE/DELETE` grants to `authenticated`), revokes all privileges from `anon` and `public`, drops permissive `USING (true)` / `WITH CHECK (true)` policies, enables and forces Row-Level Security across all 9 tables, and enforces least-privilege role policies via `public.current_app_role()` (returning `NULL` when unconfigured).

4. **Relational Integrity & Atomic Server-Authoritative POS Checkout**
   - Added pre-migration conflict verification (plus commented read-only Section A audit queries), foreign keys (`fk_products_category`, `fk_products_supplier`, `fk_sales_customer`, `fk_stock_movements_product`), case-insensitive normalized unique SKU index (`uq_products_sku_normalized`), unique `client_request_id` idempotency index (`uq_sales_client_request_id`), `sale_items`, `business_settings`, and non-negative/enum `CHECK` constraints.
   - `POST /api/sales` and `public.process_sale(...)` validate input, verify `p_customer_id` existence and JSONB `p_items` object/integer formats before casting, verify operational role, lock product rows (`FOR UPDATE`), merge duplicate product lines, ignore client-supplied prices/taxes/totals (removing `expected_tax_percentage`), require an explicit tax rate (preserving `0%` tax-exempt while rejecting unconfigured `null`), enforce idempotency on double-submit, deduct stock, write `sale_items` + `stock_movements`, and roll back atomically if any item lacks sufficient stock.
   - Added runtime `Sale` verification (`validateAuthoritativeSale`) on both `POST /api/sales` responses and `storageService.recordAuthorizedSale`, plus `protect_customer_aggregates()` trigger preventing direct client inserts/updates from forging customer lifetime totals (`total_purchases`, `total_spent`, `avg_order_value`).
   - Replaced legacy MySQL defaults/passwords in `database/seed.sql` with clean PostgreSQL `public.user_roles` setup instructions.

5. **Reliable Awaited Cloud Sync, Per-User Cache Isolation & Outbox Retry**
   - Updated `InventoryContext` CRUD, stock, sale-status, bulk sync (`pushAllToSupabase`), and settings mutations to enforce unified `assertPrivilegedAccess()` / `assertOperationalAccess()` checks, await Supabase results, roll back and throw immediately on database policy denial, queue failed transient writes into a per-user `pendingSyncOps` outbox (`retryPendingSync()`), replace provisional local IDs with PostgreSQL-assigned identities after insert, and hydrate empty remote lists authoritatively without wiping queued local changes.
   - Scoped browser storage cache (`smart_inventory_cache_v5_${userId}`) strictly to the signed-in user ID and wiped active in-memory state on sign-out/account switch. Removed ambiguous `resetDatabase()` so browser cache clearing (`clearLocalCache`) clearly distinguishes local cache from Supabase records.

6. **Truthful Analytics, Clean Settings, XSS-Safe Media & Accessibility**
   - Removed fabricated percentage growth badges (`+14.2%`, `+6.8%`, `+12.5%`), invented 25% category revenue splits, sample store metadata, `18%` GST fallback defaults, and external `unsplash.com` fallback URLs.
   - Added `ProductThumbnail` with `sanitizeImageUrl()` (`http:`/`https:` allowlist) and `referrerPolicy="no-referrer"`, WCAG AA contrast palette refinements (`#596054`, `#9E3535`, `#8F5808`, `#2E5918`, `#464F82`), static status indicators in place of decorative pulsing/pinging dots, and one-click Auth User ID (UUID) copy buttons when `Role not configured`.

---

## PoC Verification

All verification below was run locally against in-memory/mocked HTTP handlers and file-system checks without modifying live Supabase data:

- **Automated Test Suite (`npm test`)**: **50 / 50 tests passed across 14 suites** (`tests/securityAuthConfig.test.ts`, `tests/geminiForecast.test.ts`, `tests/salesCheckout.test.ts`, `tests/analyticsAndDates.test.ts`, `tests/adminUsersAndRoles.test.ts`, `tests/databaseMigration.test.ts`, `tests/storageAndSync.test.ts`). Verified:
  - Unauthenticated (`401`), unsigned `alg=none`, forged HMAC, expired, wrong-issuer, wrong-audience, deleted (`deleted_at`), and suspended (`banned_until`) tokens are rejected.
  - Explicit `owner` (`public.user_roles` / `OWNER_USER_IDS`), `admin`, and `staff` roles resolve accurately via `/api/auth/me`; accounts with no configured role resolve to `null` (`Role not configured`) and receive `403 ROLE_NOT_CONFIGURED` on `/api/admin/users*`, `/api/sales`, and `/api/forecast/insights`.
  - Staff accounts claiming `user_metadata.role = 'owner'` remain `staff` and receive `403 FORBIDDEN` on `/api/admin/users*`; non-owner admins cannot assign `'owner'` (`403 FORBIDDEN`) or change their own role (`400 VALIDATION_ERROR`).
  - `POST /api/sales` rejects unauthenticated (`401`), unconfigured-role (`403 ROLE_NOT_CONFIGURED`), and malformed (`400`) orders, overrides spoofed client unit prices/totals, prevents double-submit stock deduction via `client_request_id`, supports `0%` tax-exempt while failing with `422 TAX_NOT_CONFIGURED` on `null`, merges duplicate lines to block overselling, rolls back multi-item failures atomically (`409 INSUFFICIENT_STOCK`), maps Supabase RPC error codes (`PGRST202` -> `503 MIGRATION_REQUIRED`), and rejects malformed/mismatched RPC JSON (`502 UPSTREAM_ERROR`).
  - Per-user cache scoping isolates cached data across user accounts and wipes active in-memory state on sign-out; authoritative empty remote lists clear deleted rows while preserving queued `pendingSyncOps` outbox records; `sanitizeImageUrl` blocks `javascript:`/`data:` URLs; zero `unsplash.com` or `resetDatabase` references remain in `src/`.
  - Zero-sales analytics return `₹0` and `null` comparisons without `NaN` or fabricated growth; month-end (`2026-03-31`), year-end (`2025-12-31`), and `UTC` vs `Asia/Kolkata` boundary timestamps bucket accurately.
  - Migration SQL (`001_security_integrity_and_atomic_sales.sql`) and `SUPABASE_MASTER_SCHEMA_SQL` contain zero active `USING (true)` / `WITH CHECK (true)` policies, revoke `anon`/`public` grants, grant only `SELECT` on `public.user_roles` to `authenticated`, force RLS on `user_roles` and all 8 business tables, return `NULL` when no role is assigned, validate `p_customer_id` + `p_items` JSONB, protect customer aggregates via trigger, and use `FOR UPDATE` locking in `process_sale`.
- **Static & Build Verification**:
  - `npx tsc --noEmit`: 0 TypeScript errors.
  - `npm run build` (`compile_applet`), ESLint (`lint_applet`), and `bun audit`: verified clean build, lint check, and zero dependency vulnerabilities.
- **Not Verified Against Live Supabase (Safety Boundary & Missing Credentials)**:
  - Live PostgreSQL execution of `001_security_integrity_and_atomic_sales.sql` (including `public.user_roles`, live RLS enforcement, `protect_customer_aggregates` trigger, and `process_sale` RPC) was intentionally withheld from production (`kfrouccjwbyvyxlromgz`) until run on an isolated dev/staging branch.
  - Live Owner role assignment was intentionally NOT guessed or applied; the Owner must assign their own verified Supabase Auth `user_id` UUID.
  - Live Auth Admin user listing/inviting (`/api/admin/users*`) and live SMTP password-recovery email delivery require configuring `SUPABASE_SERVICE_ROLE_KEY` on the server and SMTP/users in Supabase.
