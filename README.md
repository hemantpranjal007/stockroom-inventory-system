# Stockroom: Inventory & Sales Management System

![CI](https://github.com/hemantpranjal007/stockroom-inventory-system/actions/workflows/ci.yml/badge.svg)

Full-stack inventory, billing and analytics for a small shop or club store. React + Vite, Express, **Postgres** (via `pg`), JWT auth with roles, PDF invoices, one-container Docker deploy.

<!-- Add screenshots to docs/img/ and uncomment:
![Dashboard](docs/img/dashboard.png)
![Billing](docs/img/billing.png)
-->

## Features
- **Multi-tenant**: each signup creates its own isolated shop. Staff join via an invite code. Every query is scoped by `shop_id` — no tenant can read or write another's data.
- **Auth & roles**: JWT login. `admin` manages products, stock and users; `staff` can sell and view. Enforced on the server, not just hidden in the UI.
- **Products & stock**: CRUD, search, reorder levels, append-only stock ledger.
- **Billing**: cart to atomic checkout to PDF invoice, with idempotency keys against double-submits.
- **Low-stock alerts**: badge and banner when `stock <= reorder_level`.
- **Dashboard**: revenue, profit, 14-day trend, top products, category split.
- **Sales history**: keyset pagination and date filters.

## Engineering decisions

| Problem | Decision |
|---|---|
| Overselling | `UPDATE ... SET stock = stock - ? WHERE id = ? AND stock >= ?` and check rows changed, inside one transaction. Any short line rolls the whole sale back. `CHECK(stock >= 0)` is the DB backstop. |
| Float rounding | All money is **integer paise**. Floats never touch storage; conversion happens only at the UI edge. |
| Double-clicked "Complete sale" / retries | Client sends an `idempotencyKey`; a repeat returns the original sale (HTTP 200) instead of creating a second. |
| Duplicate cart lines | Merged by product before the stock check. |
| Price edits rewriting history | `sale_items` snapshots unit price and cost. |
| Auditability | `stock = SUM(movements)` is an invariant, covered by a test. |
| Deep sales history | Keyset pagination (`before=<id>`), stable under inserts, no OFFSET scans. |
| Input trust | Zod schemas on every route; one error shape `{error, details[]}`. |
| Invoice number race | `shop_invoice_seq` table locked with `SELECT FOR UPDATE` inside the checkout transaction; concurrent checkouts in the same shop always get distinct numbers. |
| Product lock ordering | Products are locked in ascending `id` order inside the checkout transaction to prevent deadlocks when two carts overlap. |

Layers: `routes/` (HTTP + validation) → `services/` (business rules, transactions) → `db/` (schema, connection). Services contain the logic and know nothing about HTTP. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start (Node 20+)
```bash
npm run setup      # installs root, server and client deps
npm run seed       # demo data + logins
npm run dev        # API :4000 + UI :5173, one terminal
```
Open http://localhost:5173. Seeded logins: `admin / admin12345` (full access), `staff / staff12345` (sell only).

PowerShell 5.1 has no `&&`; use the npm scripts above, which avoid it.

**Single-port mode** (what Docker runs): `npm run build && npm start`, then http://localhost:4000.

## Configuration
Copy `server/.env.example` to `server/.env`.

| Var | Purpose |
|---|---|
| `DATABASE_URL` | **Required.** Postgres connection string, e.g. `postgres://user:pass@host/db`. |
| `DATABASE_URL_TEST` | Separate Postgres DB used by `npm test`. Falls back to `DATABASE_URL` if unset. |
| `PGSSL` | Set to `disable` for a local Postgres without TLS. Neon and most hosted providers require TLS (default). |
| `JWT_SECRET` | **Required in production.** Server refuses to boot without it. |
| `ADMIN_USER` / `ADMIN_PASSWORD` | Creates the first admin when the users table is empty on first boot. |
| `SHOP_NAME`, `SHOP_ADDRESS`, `INVOICE_PREFIX` | Appear on invoices. |
| `CORS_ORIGIN` | Only if the UI is hosted separately. |

## Tests
```bash
npm test
```
Vitest + Supertest against a real Postgres database (set `DATABASE_URL_TEST` to a throwaway DB). Covers auth and RBAC, validation, checkout atomicity and rollback, duplicate-line merge, idempotency, concurrent checkout uniqueness, ledger invariant, pagination, invoice PDF, dashboard KPIs, and full tenant isolation.

## Deploy

**Docker Compose (local/self-hosted)**
```bash
# .env must contain DATABASE_URL, JWT_SECRET, ADMIN_PASSWORD
docker compose up --build -d
```

**Render** — import the repo; `render.yaml` configures a Docker web service. Set `DATABASE_URL`, `ADMIN_PASSWORD` in the Render dashboard (use Render's Postgres add-on or any external Postgres URL).

**Fly.io**
```bash
fly launch
fly secrets set DATABASE_URL="postgres://..." JWT_SECRET=$(openssl rand -hex 32) ADMIN_PASSWORD=choose-one
fly deploy
```

**Vercel** — `vercel.json` deploys the React client as a Vite app and the Express server as a serverless function. Set `DATABASE_URL` and `JWT_SECRET` in Vercel's environment settings.

## Known limitations
- No refresh tokens or password reset; JWT lives in `localStorage` (XSS-exposed). Production would use httpOnly cookies.
- The invoice link passes the JWT as a `?token=` query parameter so it opens in a new tab. It leaks into server access logs and browser history; a short-lived signed URL would be better.
- No returns/refunds or purchase orders.
- Login does not scope by shop: if the same username exists in two different shops, whichever row was inserted first wins. A shop-discriminated login (e.g. supplying the invite code) would resolve this.

## Roadmap
httpOnly cookie sessions, returns, purchase orders.
