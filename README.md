# Eneba Marketplace — Intern Assignment 2027

A full-stack digital game key marketplace inspired by **eneba.com**, built with **React + TypeScript**, **PHP 8.3 REST API**, and **PostgreSQL** (`db.sql`).

---

## Features Implemented

- **Database-Driven Homepage (`/`)**: Every homepage block (`hero_banner`, `category_strip`, `product_grid`, `deals_grid`) is stored in PostgreSQL (`homepage_sections` & `homepage_items`) and served by `GET /api/homepage`. Nothing is hardcoded in the frontend.
- **Store / Catalog (`/store`)**: Browse all products with filters for **category**, **platform**, **region**, **min/max price**, **sort order** (popularity/relevance, price low-high, price high-low, newest, A-Z), and **search by name**, with pagination.
- **Global Typo-Tolerant Search**: Accessible from the sticky header on every screen with live autocomplete suggestions. Powered by PostgreSQL's `pg_trgm` extension (`word_similarity`, `similarity`, GIN trigram index `idx_products_name_trgm`, plus `ILIKE`), so queries like `eldn rng`, `cyberpnk`, or `witchr` still match accurately.
- **Product Page (`/product/:slug`)**: Displays game metadata (platforms, regions, developer, publisher, release date, description), highlights the lowest-price verified offer, and lists all active seller offers with seller rating, verified status, region, and live key stock so buyers can compare and choose.
- **Hybrid Cart (`/cart`)**: Guests can add offers to a local cart immediately; signing in automatically syncs guest cart items into PostgreSQL (`carts` & `cart_items`).
- **Protected Checkout & Instant Key Delivery (`/checkout`)**:
  - Requires authentication.
  - Simulated payment methods (`simulated_card`, `eneba_wallet_test`, `paypal_sandbox`) — no real money involved.
  - Idempotent checkout via `payments.idempotency_key` prevents accidental double charges.
  - Atomic inventory reservation using `SELECT ... FROM digital_keys WHERE status = 'available' FOR UPDATE SKIP LOCKED LIMIT 1` prevents overselling under concurrent requests.
  - Digital keys are stored encrypted at rest using `pgcrypto` (`pgp_sym_encrypt`) and decrypted (`pgp_sym_decrypt`) only upon delivery and in the buyer's order history.
- **Authentication & Order History (`/login`, `/register`, `/orders`)**:
  - Bcrypt password hashing (`password_hash` / `password_verify`) and SHA-256 hashed opaque session tokens stored in `user_sessions`.
  - Protected routes (`/checkout`, `/orders`) redirect guests to `/login?redirect=...`.
  - Buyers can reveal and copy their purchased digital keys anytime from `/orders`.
- **Eneba Styling**: Authentic deep purple palette (`#4618AC`, `#34137C`, `#1F0A4D`), signature yellow CTAs (`#FAD318`), pink/magenta deal tags (`#E41B88`), emerald instant-delivery indicators (`#23C299`), and responsive card grids.
- **Seller Portal & Async Chunked CSV Key Uploads (`/seller`)**:
  - Any signed-in user can activate a Seller Account (`sellers.user_id`) and manage their own offers and key inventory.
  - **Streaming Data Chunking (`O(1)` RAM)**: `POST /api/seller/imports` streams uploaded `.csv` files line-by-line via `fgetcsv`, splits rows into configurable chunks (e.g. 100–1,000 rows/chunk), enqueues them into PostgreSQL (`import_jobs` + `import_job_chunks`), and returns `202 Accepted` immediately.
  - **Parallel Multi-Worker Pool**: `backend/scripts/worker_pool.php` supervises `WORKER_CONCURRENCY` (default: 4) parallel worker processes (`worker.php`) that claim chunks concurrently via `FOR UPDATE SKIP LOCKED`, upsert seller offers, and batch-insert encrypted `digital_keys` (`pgp_sym_encrypt` + SHA-256 `key_hash` deduplication).
  - **Live Progress & Benchmark**: The Seller UI polls job & per-chunk worker breakdown in real time and includes a one-click **Test Big Upload (2,000 keys)** generator.
- **Per-User Rate Limiting, Code Validation Circuit Breaker & Compensating Retries**:
  - **Per-User Rate Limiting**: PostgreSQL-backed atomic window counters (`rate_limits`) enforce separate limits per authenticated user (`user:<id>`) or IP (`ip:<addr>`) across tiered route policies (`auth`, `csv_upload`, `checkout`, `search`, `default`), returning `X-RateLimit-*` headers and `429 Too Many Requests` + `Retry-After` on overflow.
  - **Code Validation Service + Circuit Breaker**: `CodeValidationService` validates digital keys (syntax, publisher revocation checks, and simulated upstream DRM gateway) through a shared PostgreSQL `CircuitBreaker` (`CLOSED` → `OPEN` → `HALF_OPEN` → `CLOSED`). Includes a live simulator toggle (`healthy` / `flaky` / `outage`) in `/seller`.
  - **Compensating Operations & Automatic Exponential-Backoff Retries**: Failed HTTP uploads automatically retry up to 3× (`1s → 2s → 4s`, honoring `Retry-After` on `429`), and failed background CSV chunks roll back cleanly and auto-retry up to 5× with exponential backoff (`2s → 4s → 8s → 16s`, aligned with circuit-breaker recovery when `OPEN`) — zero manual retry required. Checkout automatically disables revoked keys and swaps in a healthy replacement (or releases reserved keys on outage), recording every compensation in `compensation_logs`.
- **Admin Dashboard (`/admin`) & Purchase Discount Codes**:
  - Role-based access control (`users.role`: `user` / `admin`) enforced on both backend (`Auth::requireAdmin()` → `403 Forbidden`) and frontend (`/admin`).
  - Live platform KPIs (revenue, discount savings, orders, users, sellers, vault stock, circuit breaker state), user moderation (suspend/activate), catalog product creation/visibility toggles, homepage CMS section management (`homepage_sections` / `homepage_items`), and platform-wide order oversight.
  - Full promo code lifecycle (`discount_codes`): create percentage or fixed-amount codes with minimum order thresholds and usage caps (`max_uses`), toggle active/inactive, validate live on `/checkout` (`POST /api/discounts/validate`), and atomically lock & increment `used_count` (`FOR UPDATE`) during checkout. Starter codes: `ENEBA10` (10% off), `SAVE5` (€5 off €20+), `VIP25` (25% off €35+).
- **Password Reset Flow, User Profile & Order Invoice Download**:
  - Uses `password_reset_tokens` with SHA-256 hashed 30-minute tokens (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`), revoking all older `user_sessions` on reset (`/forgot-password` & `/reset-password`).
  - Dedicated **User Profile Page (`/profile`)** showing personal account data, role/status badges, purchase & promo savings stats, display name/email editor, password change form, and active session management with one-click revocation (`GET/POST /api/profile`, `POST /api/profile/password`, `DELETE /api/profile/sessions/{id}`).
  - One-click **Download Invoice** (`GET /api/orders/{id}/receipt`) on `/orders` exports a formatted `.txt` receipt containing order metadata, discounts, and delivered digital activation keys.

---

## Architecture & Key Decisions

| Layer | Technology | Rationale |
| --- | --- | --- |
| **Frontend** | React 18 + TypeScript + Vite | Type-safe UI, fast builds, zero runtime bloat, clean CSS variables for Eneba design system |
| **Backend** | PHP 8.3 (vanilla PSR-4 + PDO `pdo_pgsql`) | Zero heavy framework magic — every controller, SQL query, transaction, and auth check is transparent and easy to explain |
| **Database** | PostgreSQL 16 (`db.sql` + `seed.sql`) | Uses `pgcrypto` (key encryption & SHA-256 hashes) and `pg_trgm` (GIN trigram index for typo-tolerant search) |
| **Deployment** | Docker Compose + `render.yaml` | One-command local run and one-click free-tier deployment on Render (or Render API + Vercel frontend) |

---

## Quick Start (Local with Docker Compose)

1. Ensure Docker Desktop is running.
2. From the repository root, run:
   ```bash
   docker compose up --build
   ```
3. Open the app:
   - **Frontend**: http://localhost:3000
   - **Backend API Health**: http://localhost:8080/api/health
   - **PostgreSQL**: `localhost:5432` (db: `eneba`, user/pass: `postgres`/`postgres`)

### Demo Accounts
- **Buyer / Seller:** `demo@eneba.local` / `Demo1234!`
- **Administrator:** `admin@eneba.local` / `Admin1234!`
- *(Both have one-click quick-fill buttons on `/login`, or you can register any new account.)*

---

## API Reference

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Health check & DB connectivity |
| `POST` | `/api/auth/register` | Public | Create user account & session token |
| `POST` | `/api/auth/login` | Public | Sign in & receive Bearer token |
| `POST` | `/api/auth/logout` | Optional | Revoke current session token |
| `GET` | `/api/auth/me` | Required | Current authenticated user |
| `POST` | `/api/auth/forgot-password` | Public | Generate hashed 30-min reset token in `password_reset_tokens` |
| `POST` | `/api/auth/reset-password` | Public | Verify token, update password & revoke old sessions |
| `GET` | `/api/profile` | Required | View user data, purchase stats, seller status & active sessions |
| `POST` | `/api/profile` | Required | Update display name and email |
| `POST` | `/api/profile/password` | Required | Change password & revoke other active sessions |
| `DELETE` | `/api/profile/sessions/{id}` | Required | Revoke an active login session |
| `GET` | `/api/homepage` | Public | Dynamic homepage sections & items from DB |
| `GET` | `/api/products/filters` | Public | Categories, platforms, regions, price bounds |
| `GET` | `/api/products` | Public | Paginated, filterable, sortable, searchable catalog |
| `GET` | `/api/products/{slug}` | Public | Single product details + seller offers |
| `GET` | `/api/search?q=...` | Public | Typo-tolerant `pg_trgm` autocomplete search |
| `GET` | `/api/cart` | Required | Active cart items & totals |
| `POST` | `/api/cart/items` | Required | Add offer to cart |
| `DELETE` | `/api/cart/items/{offerId}` | Required | Remove offer from cart |
| `POST` | `/api/cart/sync` | Required | Merge guest cart offer IDs on login |
| `POST` | `/api/checkout` | Required | Atomic key reservation, simulated payment & delivery |
| `GET` | `/api/orders` | Required | Order history with decrypted digital keys |
| `GET` | `/api/orders/{id}` | Required | Single order details with decrypted digital keys |
| `GET` | `/api/seller/me` | Required | Seller profile, stock stats, and active offers |
| `POST` | `/api/seller/register` | Required | Activate seller account for signed-in user |
| `GET` | `/api/seller/catalog` | Required | Product & region lookup options for CSV uploads |
| `POST` | `/api/seller/imports` | Required | Stream & chunk CSV upload into background queue (`202`) |
| `GET` | `/api/seller/imports` | Required | List seller CSV import jobs with live progress |
| `GET` | `/api/seller/imports/{id}` | Required | Job detail + per-chunk parallel worker breakdown |
| `GET` | `/api/system/resilience` | Required | Live Circuit Breaker state & compensation audit log |
| `POST` | `/api/system/validator/mode` | Required | Toggle simulated validator mode (`healthy`/`flaky`/`outage`) |
| `POST` | `/api/discounts/validate` | Required | Validate a discount code against cart subtotal |
| `GET` | `/api/admin/overview` | Admin | Platform KPIs, recent orders & circuit breaker status |
| `GET` | `/api/admin/users` | Admin | List registered users & roles |
| `POST` | `/api/admin/users/{id}/status` | Admin | Suspend/activate user or update role |
| `GET` | `/api/admin/discounts` | Admin | List all discount codes & redemption counts |
| `POST` | `/api/admin/discounts` | Admin | Create new percentage or fixed-amount promo code |
| `POST` | `/api/admin/discounts/{id}/toggle` | Admin | Enable or disable a discount code |
| `GET` | `/api/admin/products` | Admin | List catalog products & stock counts |
| `POST` | `/api/admin/products` | Admin | Create a new catalog product |
| `POST` | `/api/admin/products/{id}/toggle` | Admin | Show or hide a catalog product |
| `GET` | `/api/admin/homepage` | Admin | List all homepage CMS sections |
| `POST` | `/api/admin/homepage/sections` | Admin | Create a new homepage CMS block |
| `POST` | `/api/admin/homepage/sections/{id}/toggle` | Admin | Toggle homepage block visibility |
| `POST` | `/api/admin/homepage/sections/{id}/items` | Admin | Add a product/banner item to a homepage block |
| `GET` | `/api/orders/{id}/receipt` | Required | Download formatted `.txt` order invoice & keys |

---

## Automated Testing

### 1. Frontend Component & Flow Tests (Vitest + React Testing Library)
```bash
npm --prefix frontend test
```
Covers:
- `HomePage.test.tsx`: Database-driven dynamic blocks (`hero_banner`, `category_strip`, `product_grid`) & error fallback.
- `SearchBar.test.tsx`: Debounced typo-tolerant search (`eldn rng`) and live autocomplete dropdown.
- `ProductPage.test.tsx`: Multi-seller offer comparison, Best Price highlight, and Add-to-Cart state transition.
- `ProtectedRoute.test.tsx`: Guest redirection to `/login` and authenticated route access.
- `SellerPage.test.tsx`: Seller onboarding, CSV import auto-retry status, Circuit Breaker mode toggle, and automatic HTTP retry on transient `503` upload failures.

### 2. Backend E2E & Resilience Suite (PHP + PostgreSQL + Workers)
With Docker Compose running (`docker compose up -d`):
```bash
docker compose exec backend php /app/tests/run_tests.php
```
Covers 9 end-to-end scenarios:
1. Database-driven homepage blocks
2. `pg_trgm` typo-tolerant search (`eldn rng`, `cyberpnk`)
3. Store filtering (`max_price`) and `price_asc` sorting
4. Registration, duplicate email rejection (`409`), login, and protected route `401` enforcement
5. Cart, idempotent checkout replay (zero double-charge), and decrypted `ENB-` key delivery
6. Per-user rate limiting isolation (User A hits `429` with `Retry-After`; User B still receives `200`)
7. Seller activation + 600-row chunked parallel CSV upload (valid, duplicate, and revoked keys)
8. Circuit breaker outage trip → compensating rollback & auto-retry log → automatic worker recovery once healthy
9. Checkout compensating swap (revoked key marked `disabled`, healthy key delivered)

---

## Deploying to Render (Free Tier)

This repo includes a `render.yaml` Blueprint that provisions:
1. Managed PostgreSQL (`eneba-db`)
2. PHP 8.3 Docker Web Service (`eneba-api`) — automatically runs `db.sql` and `seed.sql` on first boot via `AUTO_MIGRATE=true`
3. Static React Frontend (`eneba-web`) with SPA rewrites

Steps:
1. Push this repository to GitHub.
2. In Render Dashboard, click **New → Blueprint**, connect your GitHub repo, and click **Apply**.
3. Once deployed, open the `eneba-web` public URL.

*(Alternatively, you can deploy `frontend/` to **Vercel** by setting `Root Directory = frontend` and `VITE_API_URL = https://<your-render-api>.onrender.com`.)*

---

## Project Logs & AI Chat History

- [PROJECT_LOG.md](./PROJECT_LOG.md) — Chronological record of work accomplished and session summaries.
- [CHAT_HISTORY.md](./CHAT_HISTORY.md) — Full AI agent conversation history (prompts and responses) for assignment submission.
