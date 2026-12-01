# Project Log — `enebaSite`

This file records conversations and accomplished work for the `enebaSite` project.

---

## Project Overview

- **Workspace:** `c:\Users\RNGBO\Desktop\prak\eneba\enebaSite`
- **Domain:** Digital game key marketplace (Eneba-style storefront)
- **Current Stack / Artifacts:** PostgreSQL database schema (`db.sql`)

---

## Accomplished Work

### 1. Database Schema (`db.sql`)
- **Completed:** 2026-11-30 (pre-existing prior to log setup)
- **File:** `db.sql`
- **Summary:** Designed and wrote the initial PostgreSQL schema using `pgcrypto` and `pg_trgm` extensions across 9 domains (16 tables + indexes):
  1. **Users & Auth:** `users`, `user_sessions`, `password_reset_tokens`
  2. **Catalog:** `categories` (hierarchical via `parent_id`), `products`, `platforms`, `product_platforms`, `regions`, `product_regions`
  3. **Marketplace:** `sellers`, `offers` (with price/seller indexes)
  4. **Digital Inventory:** `digital_keys` (encrypted keys via `BYTEA`, `key_hash`, status lifecycle `available`/`reserved`/`sold`/`disabled`, partial index for available keys)
  5. **Homepage CMS:** `homepage_sections`, `homepage_items` (JSONB configuration/metadata, scheduling via `starts_at`/`ends_at`)
  6. **Cart:** `carts` (unique partial index enforcing one active cart per user), `cart_items`
  7. **Orders:** `orders`, `order_items` (snapshotted product/seller/price/region fields)
  8. **Payments & Delivery:** `payments` (idempotency key, provider reference), `deliveries` (1-to-1 link between `order_items` and `digital_keys`)
  9. **Search & Lookup Indexes:** GIN trigram index on `products.name`, category index, active homepage position index

### 2. Project Conversation & Work Tracking Setup
- **Completed:** 2026-11-30
- **Files:** `PROJECT_LOG.md`, `AGENTS.md`
- **Summary:**
  - Created `PROJECT_LOG.md` to track completed milestones and conversation history.
  - Added workspace rule `AGENTS.md` so future agent conversations in this project automatically append conversation summaries and completed work to `PROJECT_LOG.md`.

### 3. Full-Stack Eneba Marketplace Implementation (PHP 8.3 + React/TypeScript + PostgreSQL)
- **Completed:** 2026-12-01
- **Files:** `seed.sql`, `backend/**`, `frontend/**`, `docker-compose.yml`, `render.yaml`, `README.md`, `.gitignore`, `CHAT_HISTORY.md`
- **Summary:**
  - Created idempotent `seed.sql` with 16 products, 6 categories, 7 platforms, 4 regions, 5 sellers, 36 multi-seller offers, encrypted digital keys (`pgcrypto`), demo user, and 5 database-driven homepage blocks.
  - Built zero-dependency PHP 8.3 REST API (`backend/`) supporting session auth, database-driven `/api/homepage`, filterable/sortable `/api/products`, `pg_trgm` typo-tolerant `/api/search`, persistent `/api/cart`, atomic `FOR UPDATE SKIP LOCKED` `/api/checkout` with idempotent simulated payments and `pgp_sym_decrypt` key delivery, and `/api/orders`.
  - Built Eneba-styled React + TypeScript + Vite frontend (`frontend/`) with dynamic homepage renderer, store catalog with filters & pagination, global autocomplete search bar, multi-seller product detail page, hybrid guest/DB cart, protected checkout, and order/key vault.
  - Verified TypeScript strict check (`tsc`) and Vite production build (`dist/`) cleanly.
  - Added `docker-compose.yml`, `backend/Dockerfile` (with `AUTO_MIGRATE` script), `frontend/Dockerfile` + `nginx.conf`, `render.yaml` Blueprint, `README.md`, and full `CHAT_HISTORY.md` export.

### 4. Seller Accounts, Streaming Chunked CSV Uploads & Parallel Background Worker Pool
- **Completed:** 2026-12-01
- **Files:** `migrations/002_seller_imports.sql`, `backend/src/Controllers/SellerController.php`, `backend/src/Controllers/ImportController.php`, `backend/scripts/worker.php`, `backend/scripts/worker_pool.php`, `backend/scripts/init_db.php`, `backend/public/index.php`, `frontend/src/pages/SellerPage.tsx`, `frontend/src/types/index.ts`, `frontend/src/api/client.ts`, `frontend/src/App.tsx`, `frontend/src/components/Header.tsx`, `frontend/src/styles/eneba.css`, `docker-compose.yml`, `backend/Dockerfile`, `frontend/nginx.conf`, `render.yaml`, `README.md`, `CHAT_HISTORY.md`
- **Summary:**
  - Added additive SQL migration `002_seller_imports.sql` linking `sellers.user_id` -> `users(id)` and creating PostgreSQL queue tables `import_jobs` and `import_job_chunks`.
  - Built streaming CSV ingestion (`POST /api/seller/imports`) that reads large CSVs in constant memory (`fgetcsv`), chunks rows into `import_job_chunks`, and returns `202 Accepted`.
  - Built `worker_pool.php` supervisor spawning `WORKER_CONCURRENCY=4` parallel `worker.php` processes claiming chunks via `FOR UPDATE SKIP LOCKED`, batch-inserting encrypted `digital_keys` via `pgcrypto`, and updating live job progress.
  - Built `/seller` React UI with seller onboarding, CSV uploader, configurable chunk size, one-click 2,000-key benchmark CSV uploader, live chunk/worker inspector, and active inventory table.
  - Wired dedicated `worker` service in `docker-compose.yml` and embedded worker pool option in `render.yaml`; verified `tsc && vite build` passes cleanly.

### 5. Per-User Rate Limiting, Code Validation Circuit Breaker & Compensating Retries
- **Completed:** 2026-12-01
- **Files:** `migrations/003_resilience_rate_limit.sql`, `backend/src/Services/RateLimiter.php`, `backend/src/Services/CircuitBreaker.php`, `backend/src/Services/CodeValidationService.php`, `backend/src/Services/CircuitOpenException.php`, `backend/src/Services/TransientValidationException.php`, `backend/src/Controllers/ResilienceController.php`, `backend/src/Controllers/ImportController.php`, `backend/src/Controllers/CheckoutController.php`, `backend/scripts/worker.php`, `backend/scripts/init_db.php`, `backend/public/index.php`, `backend/Dockerfile`, `docker-compose.yml`, `frontend/src/pages/SellerPage.tsx`, `frontend/src/types/index.ts`, `frontend/src/api/client.ts`, `README.md`, `CHAT_HISTORY.md`
- **Summary:**
  - Added PostgreSQL-backed per-user/per-IP rate limiting (`rate_limits`) with tiered route policies (`auth`, `csv_upload`, `checkout`, `search`, `default`), `X-RateLimit-*` headers, and `429 Too Many Requests`.
  - Built `CodeValidationService` protected by a shared PostgreSQL `CircuitBreaker` (`CLOSED`/`OPEN`/`HALF_OPEN`) with live `healthy`/`flaky`/`outage` simulation modes.
  - Added automatic exponential-backoff retries (`5s -> 10s -> 20s`), atomic compensating rollbacks, manual `POST /api/seller/imports/{id}/retry`, checkout revoked-key disable-and-swap compensation, `compensation_logs` audit trail, and a live Resilience & Circuit Breaker panel in `/seller`.

### 6. Automated Testing Suites (Backend E2E + Frontend Vitest)
- **Completed:** 2026-12-01
- **Files:** `backend/tests/run_tests.php`, `frontend/package.json`, `frontend/vite.config.ts`, `frontend/tsconfig.json`, `frontend/src/test/setup.ts`, `frontend/src/__tests__/HomePage.test.tsx`, `frontend/src/__tests__/SearchBar.test.tsx`, `frontend/src/__tests__/ProductPage.test.tsx`, `frontend/src/__tests__/ProtectedRoute.test.tsx`, `frontend/src/__tests__/SellerPage.test.tsx`, `README.md`, `CHAT_HISTORY.md`
- **Summary:**
  - Created a 9-scenario PHP E2E & resilience test suite (`backend/tests/run_tests.php`) testing homepage blocks, `pg_trgm` typo-tolerant search, catalog filtering/sorting, auth/protected routes, idempotent checkout & key decryption, per-user rate-limit isolation, 600-row chunked parallel CSV upload, circuit breaker outage/recovery, and checkout compensating key swap.
  - Configured Vitest + React Testing Library + jsdom and wrote 5 frontend test suites (8 tests) covering HomePage, SearchBar, ProductPage, ProtectedRoute, and SellerPage; verified all 5 suites (8/8 tests) pass and `tsc && vite build` succeeds.

### 7. Fully Automatic Retries for Failed CSV Uploads & Chunks
- **Completed:** 2026-12-01
- **Files:** `migrations/003_resilience_rate_limit.sql`, `backend/scripts/worker.php`, `backend/src/Controllers/ImportController.php`, `backend/public/index.php`, `frontend/src/api/client.ts`, `frontend/src/pages/SellerPage.tsx`, `frontend/src/styles/eneba.css`, `backend/tests/run_tests.php`, `frontend/src/__tests__/SellerPage.test.tsx`, `README.md`, `CHAT_HISTORY.md`
- **Summary:**
  - Replaced manual retries (`POST /api/seller/imports/{id}/retry` and the manual Retry button) with fully automatic exponential-backoff retries at both layers:
    - **Frontend HTTP upload**: `uploadCsvImport` auto-retries transient network/`5xx`/`429` failures up to 3× (`1s -> 2s -> 4s`, respecting `Retry-After`) with a live status banner.
    - **Backend parallel workers**: `worker.php` rolls back and auto-retries any failed chunk up to 5× (`2s -> 4s -> 8s -> 16s`, aligned with circuit-breaker recovery when `OPEN`) and logs `rollback_and_auto_retry` in `compensation_logs`.
  - Updated backend E2E Scenario 8 and `SellerPage.test.tsx`; verified 5/5 frontend suites (9/9 tests) pass.

### 8. Admin Dashboard & Purchase Discount Codes
- **Completed:** 2026-12-01
- **Files:** `migrations/004_admin_and_discounts.sql`, `backend/src/Auth.php`, `backend/src/Controllers/AuthController.php`, `backend/src/Controllers/DiscountController.php`, `backend/src/Controllers/AdminController.php`, `backend/src/Controllers/CheckoutController.php`, `backend/src/Controllers/OrderController.php`, `backend/public/index.php`, `backend/scripts/init_db.php`, `backend/Dockerfile`, `docker-compose.yml`, `frontend/src/types/index.ts`, `frontend/src/api/client.ts`, `frontend/src/pages/CheckoutPage.tsx`, `frontend/src/pages/OrdersPage.tsx`, `frontend/src/pages/LoginPage.tsx`, `frontend/src/pages/AdminPage.tsx`, `frontend/src/App.tsx`, `frontend/src/components/Header.tsx`, `backend/tests/run_tests.php`, `frontend/src/__tests__/CheckoutDiscount.test.tsx`, `frontend/src/__tests__/AdminPage.test.tsx`, `README.md`, `CHAT_HISTORY.md`
- **Summary:**
  - Added RBAC (`users.role`, seeded `admin@eneba.local` / `Admin1234!`) and `discount_codes` table (seeded `ENEBA10`, `SAVE5`, `VIP25`) plus discount tracking on `orders`.
  - Built `DiscountController` (`POST /api/discounts/validate`) and atomic `FOR UPDATE` promo code redemption in `CheckoutController`.
  - Built `AdminController` (`/api/admin/overview`, `/users`, `/discounts`, toggle/create) and `AdminPage.tsx` (`/admin`) with KPI cards, discount code manager, recent orders, and user moderation.
  - Added backend E2E Scenario 10 and 2 new frontend Vitest suites (`CheckoutDiscount.test.tsx`, `AdminPage.test.tsx`); verified 7/7 frontend suites (12/12 tests) and `tsc && vite build` pass cleanly.

### 9. Password Reset Flow, Complete Admin Functions (Catalog & Homepage CMS) & Invoice Download
- **Completed:** 2026-12-01
- **Files:** `backend/src/Controllers/AuthController.php`, `backend/src/Controllers/OrderController.php`, `backend/src/Controllers/AdminController.php`, `backend/public/index.php`, `frontend/src/types/index.ts`, `frontend/src/api/client.ts`, `frontend/src/pages/ForgotPasswordPage.tsx`, `frontend/src/pages/ResetPasswordPage.tsx`, `frontend/src/pages/LoginPage.tsx`, `frontend/src/pages/OrdersPage.tsx`, `frontend/src/pages/AdminPage.tsx`, `frontend/src/App.tsx`, `backend/tests/run_tests.php`, `frontend/src/__tests__/PasswordResetAndReceipt.test.tsx`, `frontend/src/__tests__/AdminPage.test.tsx`, `README.md`, `CHAT_HISTORY.md`
- **Summary:**
  - Implemented `POST /api/auth/forgot-password` & `POST /api/auth/reset-password` backed by `password_reset_tokens` (SHA-256 hashed 30-min tokens + full session revocation) and `/forgot-password` & `/reset-password` React pages.
  - Completed Admin Dashboard with Catalog Products CRUD (`GET/POST /api/admin/products`, toggle) and Homepage CMS management (`GET/POST /api/admin/homepage/sections`, toggle, add items) plus corresponding tabs in `AdminPage.tsx`.
  - Added `GET /api/orders/{id}/receipt` and one-click **Download Invoice** button on `OrdersPage.tsx`.
  - Added backend E2E Scenarios 11 & 12 and `PasswordResetAndReceipt.test.tsx`; verified 8/8 frontend suites (15/15 tests) and `tsc && vite build` pass cleanly.

### 10. User Profile Page & Session Management
- **Completed:** 2026-12-01
- **Files:** `backend/src/Controllers/ProfileController.php`, `backend/public/index.php`, `frontend/src/types/index.ts`, `frontend/src/api/client.ts`, `frontend/src/context/AuthContext.tsx`, `frontend/src/pages/ProfilePage.tsx`, `frontend/src/App.tsx`, `frontend/src/components/Header.tsx`, `backend/tests/run_tests.php`, `frontend/src/__tests__/ProfilePage.test.tsx`, `README.md`, `CHAT_HISTORY.md`
- **Summary:**
  - Built `ProfileController` (`GET/POST /api/profile`, `POST /api/profile/password`, `DELETE /api/profile/sessions/{id}`) returning user info, purchase/savings stats, seller link, and active sessions (without exposing token hashes).
  - Built `ProfilePage.tsx` (`/profile`) with account summary, KPI tiles, personal info editor, password change form, and active session revocation; wired user name link in `Header.tsx`.
  - Added backend Scenario 13 and `ProfilePage.test.tsx`; verified 9/9 frontend test suites (16/16 tests) and `tsc && vite build` pass cleanly.

### 11. GitHub & Deployment Readiness
- **Completed:** 2026-12-01
- **Files:** `frontend/vercel.json`, `.github/workflows/ci.yml`, `PROJECT_LOG.md`, `CHAT_HISTORY.md`
- **Summary:**
  - Added `frontend/vercel.json` SPA rewrite rules for Vercel deployment alongside `render.yaml` Blueprint.
  - Added GitHub Actions CI workflow (`.github/workflows/ci.yml`) running `npm ci`, `npm test`, and `npm run build`.
  - Initialized Git repository on `main`, verified `.gitignore` excludes `node_modules/` and `dist/`, and created the initial commit ready for GitHub push.

---

## Conversation Log

### 2026-11-30 — Project Progress & Conversation Tracking Setup
- **Conversation ID:** `1cdd82cc-fb29-4fa5-8f0c-15f4361e7eec`
- **User Request:** Set up recording of conversations and accomplished work for this project.
- **Findings:**
  - Workspace contained only `db.sql` (not a git repository).
  - Checked Antigravity conversation history for this project; this is the first recorded conversation.
- **Actions Taken:**
  - Documented existing database schema work from `db.sql` in `PROJECT_LOG.md`.
  - Created `AGENTS.md` rule instructing the agent to keep `PROJECT_LOG.md` updated at the end of every substantive conversation or work session.
- **Files Created:** `PROJECT_LOG.md`, `AGENTS.md`

### 2026-12-01 — Eneba Intern Assignment 2027 Full-Stack Implementation
- **Conversation ID:** `1cdd82cc-fb29-4fa5-8f0c-15f4361e7eec`
- **User Request:** Complete the Eneba Intern Assignment 2027 from the provided PDF based on the existing PostgreSQL `db.sql`.
- **Key Decisions:**
  - Backend: PHP 8.3+ REST API with PDO/PostgreSQL (selected by user for readability and interview explainability).
  - Local & Cloud Infrastructure: Docker Compose (PostgreSQL 16 + PHP API + React/Nginx) + Render Blueprint (`render.yaml`) with auto-migration.
  - Security & Data Integrity: Used `pgcrypto` (`pgp_sym_encrypt`/`pgp_sym_decrypt`) for digital key storage, `FOR UPDATE SKIP LOCKED` for race-free key reservation, `idempotency_key` on payments, and `pg_trgm` for typo-tolerant search.
- **Verification:**
  - Installed frontend dependencies (`npm install`) and passed `tsc && vite build` with zero errors.
- **Files Created/Modified:** `seed.sql`, `backend/**`, `frontend/**`, `docker-compose.yml`, `render.yaml`, `.gitignore`, `README.md`, `PROJECT_LOG.md`, `CHAT_HISTORY.md`

### 2026-12-01 — Seller Accounts, Queue, Chunking & Parallel CSV Workers
- **Conversation ID:** `1cdd82cc-fb29-4fa5-8f0c-15f4361e7eec`
- **User Request:** Add seller accounts that let users upload game access codes via CSV, backed by a queue, background workers, data chunking, and multithreading/parallelism for large CSV files.
- **Key Decisions:**
  - Used PostgreSQL `import_jobs` + `import_job_chunks` with `FOR UPDATE SKIP LOCKED` as a zero-dependency transactional queue (works in both Docker Compose and Render free tier).
  - Streamed CSV uploads with `fgetcsv()` into configurable chunks (`250` rows default) to keep API memory flat (`O(1)`).
  - Implemented `worker_pool.php` supervisor spawning 4 parallel `worker.php` processes (`proc_open`) with batched 50-row `pgp_sym_encrypt` inserts and stale-chunk recovery.
- **Verification:**
  - Ran `npm --prefix frontend run build` (`tsc && vite build`) — exited 0 cleanly in 4.70s.
- **Files Created/Modified:** `migrations/002_seller_imports.sql`, `backend/src/Controllers/SellerController.php`, `backend/src/Controllers/ImportController.php`, `backend/scripts/worker.php`, `backend/scripts/worker_pool.php`, `backend/scripts/init_db.php`, `backend/public/index.php`, `frontend/src/pages/SellerPage.tsx`, `frontend/src/types/index.ts`, `frontend/src/api/client.ts`, `frontend/src/App.tsx`, `frontend/src/components/Header.tsx`, `frontend/src/styles/eneba.css`, `docker-compose.yml`, `backend/Dockerfile`, `frontend/nginx.conf`, `render.yaml`, `README.md`, `PROJECT_LOG.md`, `CHAT_HISTORY.md`

### 2026-12-01 — Per-User Rate Limiting, Code Validation Circuit Breaker & Compensating Retries
- **Conversation ID:** `1cdd82cc-fb29-4fa5-8f0c-15f4361e7eec`
- **User Request:** Add rate limiting for separate users, a code validation service with a circuit breaker, and compensating operations/retries for failures.
- **Key Decisions:**
  - Used PostgreSQL atomic UPSERT buckets (`rate_limits`) keyed by `policy:user:<id>` (or `ip:<addr>`) so limits are enforced per user across all processes with standard `X-RateLimit-*` and `Retry-After` headers.
  - Persisted `CircuitBreaker` state (`CLOSED`/`OPEN`/`HALF_OPEN`) in PostgreSQL (`circuit_breakers`) so all 4 parallel CSV workers and checkout endpoints share circuit state.
  - Implemented exponential-backoff chunk retries (`retrying` + `next_retry_at`), atomic compensating rollbacks, checkout defective-key disable-and-swap compensation, `compensation_logs` audit history, and live UI controls in `/seller`.
- **Verification:**
  - Ran `npm --prefix frontend run build` (`tsc && vite build`) — exited 0 cleanly in 4.85s.
- **Files Created/Modified:** `migrations/003_resilience_rate_limit.sql`, `backend/src/Services/**`, `backend/src/Controllers/ResilienceController.php`, `backend/src/Controllers/ImportController.php`, `backend/src/Controllers/CheckoutController.php`, `backend/scripts/worker.php`, `backend/scripts/init_db.php`, `backend/public/index.php`, `backend/Dockerfile`, `docker-compose.yml`, `frontend/src/pages/SellerPage.tsx`, `frontend/src/types/index.ts`, `frontend/src/api/client.ts`, `README.md`, `PROJECT_LOG.md`, `CHAT_HISTORY.md`

### 2026-12-01 — Automated Backend E2E & Frontend Vitest Test Suites
- **Conversation ID:** `1cdd82cc-fb29-4fa5-8f0c-15f4361e7eec`
- **User Request:** Add proper testing scenarios for important functionality.
- **Actions Taken:**
  - Built 9-scenario PHP E2E & distributed-resilience test suite (`backend/tests/run_tests.php`) covering storefront, auth, idempotent checkout, per-user rate-limit isolation, 600-row parallel CSV import, circuit breaker outage/recovery, and compensating key swaps.
  - Configured Vitest + React Testing Library + jsdom and added 5 frontend test suites (8 tests).
- **Verification:**
  - Ran `npm --prefix frontend test`: 5/5 test files passed (8/8 tests).
  - Ran `npm --prefix frontend run build`: `tsc && vite build` exited 0 in 3.68s.
- **Files Created/Modified:** `backend/tests/run_tests.php`, `frontend/package.json`, `frontend/vite.config.ts`, `frontend/tsconfig.json`, `frontend/src/test/setup.ts`, `frontend/src/__tests__/*.test.tsx`, `README.md`, `PROJECT_LOG.md`, `CHAT_HISTORY.md`

### 2026-12-01 — Fully Automatic Upload & Chunk Retries
- **Conversation ID:** `1cdd82cc-fb29-4fa5-8f0c-15f4361e7eec`
- **User Request:** Replace manual retries with automatic retries when an upload fails.
- **Actions Taken:**
  - Removed `POST /api/seller/imports/{id}/retry` and manual retry button in `/seller`.
  - Upgraded `worker.php` to automatically roll back and retry any failed chunk up to 5× with exponential backoff aligned to circuit-breaker recovery.
  - Added automatic exponential-backoff HTTP retries (3×, honoring `Retry-After`) to `api.uploadCsvImport()` with live retry feedback in `SellerPage.tsx`.
- **Verification:**
  - Ran `npm --prefix frontend test`: 5/5 test files passed (9/9 tests).
  - Ran `npm --prefix frontend run build`: `tsc && vite build` passed cleanly.
- **Files Created/Modified:** `migrations/003_resilience_rate_limit.sql`, `backend/scripts/worker.php`, `backend/src/Controllers/ImportController.php`, `backend/public/index.php`, `frontend/src/api/client.ts`, `frontend/src/pages/SellerPage.tsx`, `frontend/src/styles/eneba.css`, `backend/tests/run_tests.php`, `frontend/src/__tests__/SellerPage.test.tsx`, `README.md`, `PROJECT_LOG.md`, `CHAT_HISTORY.md`

### 2026-12-01 — Admin Dashboard & Purchase Discount Codes
- **Conversation ID:** `1cdd82cc-fb29-4fa5-8f0c-15f4361e7eec`
- **User Request:** Add an admin dashboard and discount codes for purchases.
- **Actions Taken:**
  - Added `004_admin_and_discounts.sql` with `users.role`, seeded `admin@eneba.local`, `discount_codes`, starter codes (`ENEBA10`, `SAVE5`, `VIP25`), and `orders` discount columns.
  - Implemented `Auth::requireAdmin()`, `DiscountController`, `AdminController`, atomic promo code redemption in `CheckoutController`, discount UI on `CheckoutPage`/`OrdersPage`, and full `AdminPage` dashboard at `/admin`.
  - Added backend E2E Scenario 10 and frontend tests (`CheckoutDiscount.test.tsx`, `AdminPage.test.tsx`).
- **Verification:**
  - Ran `npm --prefix frontend test`: 7/7 test files passed (12/12 tests).
  - Ran `npm --prefix frontend run build`: `tsc && vite build` exited 0 in 7.59s.
- **Files Created/Modified:** `migrations/004_admin_and_discounts.sql`, `backend/src/Auth.php`, `backend/src/Controllers/AuthController.php`, `backend/src/Controllers/DiscountController.php`, `backend/src/Controllers/AdminController.php`, `backend/src/Controllers/CheckoutController.php`, `backend/src/Controllers/OrderController.php`, `backend/public/index.php`, `backend/scripts/init_db.php`, `backend/Dockerfile`, `docker-compose.yml`, `frontend/src/types/index.ts`, `frontend/src/api/client.ts`, `frontend/src/pages/CheckoutPage.tsx`, `frontend/src/pages/OrdersPage.tsx`, `frontend/src/pages/LoginPage.tsx`, `frontend/src/pages/AdminPage.tsx`, `frontend/src/App.tsx`, `frontend/src/components/Header.tsx`, `backend/tests/run_tests.php`, `frontend/src/__tests__/CheckoutDiscount.test.tsx`, `frontend/src/__tests__/AdminPage.test.tsx`, `README.md`, `PROJECT_LOG.md`, `CHAT_HISTORY.md`

### 2026-12-01 — Password Reset, Full Admin Catalog/CMS & Invoice Download
- **Conversation ID:** `1cdd82cc-fb29-4fa5-8f0c-15f4361e7eec`
- **User Request:** Implement password-reset flow, all remaining admin functions (catalog & homepage CMS), and invoice/receipt download.
- **Actions Taken:**
  - Built password reset flow using `password_reset_tokens` with session revocation and `/forgot-password` + `/reset-password` pages.
  - Added Admin Products CRUD and Homepage CMS section/item management endpoints and UI tabs in `/admin`.
  - Added `GET /api/orders/{id}/receipt` and one-click `.txt` invoice download in `/orders`.
  - Added backend Scenarios 11–12 and `PasswordResetAndReceipt.test.tsx`.
- **Verification:**
  - Ran `npm --prefix frontend test`: 8/8 test files passed (15/15 tests).
  - Ran `npm --prefix frontend run build`: `tsc && vite build` exited 0 in 3.92s.
- **Files Created/Modified:** `backend/src/Controllers/AuthController.php`, `backend/src/Controllers/OrderController.php`, `backend/src/Controllers/AdminController.php`, `backend/public/index.php`, `frontend/src/types/index.ts`, `frontend/src/api/client.ts`, `frontend/src/pages/ForgotPasswordPage.tsx`, `frontend/src/pages/ResetPasswordPage.tsx`, `frontend/src/pages/LoginPage.tsx`, `frontend/src/pages/OrdersPage.tsx`, `frontend/src/pages/AdminPage.tsx`, `frontend/src/App.tsx`, `backend/tests/run_tests.php`, `frontend/src/__tests__/PasswordResetAndReceipt.test.tsx`, `frontend/src/__tests__/AdminPage.test.tsx`, `README.md`, `PROJECT_LOG.md`, `CHAT_HISTORY.md`

### 2026-12-01 — User Profile Page & Active Sessions
- **Conversation ID:** `1cdd82cc-fb29-4fa5-8f0c-15f4361e7eec`
- **User Request:** Implement a user profile page where users can see their data.
- **Actions Taken:**
  - Added `ProfileController` endpoints for viewing profile data/stats/sessions, updating name/email, changing password, and revoking sessions.
  - Built `ProfilePage.tsx` at `/profile` and linked user's name in `Header.tsx` to `/profile` with a dedicated Sign Out button.
  - Added backend Scenario 13 and `ProfilePage.test.tsx`.
- **Verification:**
  - Ran `npm --prefix frontend test`: 9/9 test files passed (16/16 tests).
  - Ran `npm --prefix frontend run build`: `tsc && vite build` passed cleanly.
- **Files Created/Modified:** `backend/src/Controllers/ProfileController.php`, `backend/public/index.php`, `frontend/src/types/index.ts`, `frontend/src/api/client.ts`, `frontend/src/context/AuthContext.tsx`, `frontend/src/pages/ProfilePage.tsx`, `frontend/src/App.tsx`, `frontend/src/components/Header.tsx`, `backend/tests/run_tests.php`, `frontend/src/__tests__/ProfilePage.test.tsx`, `README.md`, `PROJECT_LOG.md`, `CHAT_HISTORY.md`

### 2026-12-01 — GitHub Push & Deployment Preparation
- **Conversation ID:** `1cdd82cc-fb29-4fa5-8f0c-15f4361e7eec`
- **User Request:** Prepare the project for GitHub push and deployment.
- **Actions Taken:**
  - Added `frontend/vercel.json` and `.github/workflows/ci.yml`.
  - Refreshed `CHAT_HISTORY.md` and `PROJECT_LOG.md`.
  - Initialized Git repository (`main`) and created a clean initial commit.
- **Files Created/Modified:** `frontend/vercel.json`, `.github/workflows/ci.yml`, `PROJECT_LOG.md`, `CHAT_HISTORY.md`

### 2026-12-01 — Fix Render Blueprint Frontend-to-API URL Resolution
- **Conversation ID:** `1cdd82cc-fb29-4fa5-8f0c-15f4361e7eec`
- **User Request:** Debug why deployed Render frontend was not connecting to the backend/database.
- **Root Cause:** Render Blueprint `fromService.property: host` passes the bare internal service slug (e.g. `eneba-api` without `.onrender.com`), causing browser fetches to `https://eneba-api/api/...` to fail.
- **Fix:** Updated `frontend/src/api/client.ts` (`resolveApiBase`) to automatically append `.onrender.com` when `VITE_API_URL` is a bare hostname without a dot.
- **Verification:** `npm --prefix frontend run build` passed in 3.65s.
- **Files Modified:** `frontend/src/api/client.ts`, `PROJECT_LOG.md`, `CHAT_HISTORY.md`
