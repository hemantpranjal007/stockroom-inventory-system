# Stockroom: Inventory & Sales Management System

![CI](https://github.com/hemantpranjal007/stockroom-inventory-system/actions/workflows/ci.yml/badge.svg)

Full-stack inventory, billing and analytics for a small shop or club store. React + Vite, Express, SQLite, JWT auth with roles, PDF invoices, one-container Docker deploy.

<!-- Add screenshots to docs/img/ and uncomment:
![Dashboard](docs/img/dashboard.png)
![Billing](docs/img/billing.png)
-->

## Features
- **Auth & roles**: JWT login. `admin` manages products, stock and users; `staff` can sell and view. Enforced on the server, not just hidden in the UI.
- **Products & stock**: CRUD, search, reorder levels, append-only stock ledger
- **Billing**: cart to atomic checkout to PDF invoice, with idempotency keys against double-submits
- **Low-stock alerts**: badge and banner when `stock <= reorder_level`
- **Dashboard**: revenue, profit, 14-day trend, top products, category split
- **Sales history**: keyset pagination and date filters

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

Layers: `routes/` (HTTP + validation) -> `services/` (business rules, transactions) -> `db/` (schema, connection). Services contain the logic and know nothing about HTTP. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/VIVA_QA.md](docs/VIVA_QA.md).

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
| `JWT_SECRET` | **Required in production.** Server refuses to boot without it. |
| `ADMIN_USER` / `ADMIN_PASSWORD` | Creates the first admin when the users table is empty. Password required in production. |
| `DB_PATH` | SQLite file (`/data/inventory.db` in Docker) |
| `SHOP_NAME`, `SHOP_ADDRESS`, `INVOICE_PREFIX` | Appear on invoices |
| `CORS_ORIGIN` | Only if the UI is hosted separately |

## Tests
```bash
npm test
```
Vitest + Supertest against in-memory SQLite: auth and RBAC, validation, checkout atomicity and rollback, duplicate-line merge, idempotency, ledger invariant, pagination, invoice PDF, dashboard KPIs. CI also runs ESLint and builds the client.

## Deploy
```bash
JWT_SECRET=$(openssl rand -hex 32) ADMIN_PASSWORD=choose-one docker compose up --build -d
```
`render.yaml` and `fly.toml` are included. SQLite needs a persistent volume and a single instance.

## Limitations (known, deliberate)
- SQLite is single-writer: one instance only. The SQL is portable; moving to Postgres is a driver and migrations change, and the atomic-decrement pattern already works there.
- No refresh tokens or password reset; JWT lives in `localStorage` (XSS-exposed). Production would use httpOnly cookies.
- The invoice link passes the JWT as a `?token=` query parameter so it opens in a new tab. It leaks into logs and history; a short-lived signed URL would be better.
- No rate limiting on `/auth/login`.
- No returns/refunds or purchase orders.

## Roadmap
Postgres + migrations, httpOnly cookie sessions, login rate limiting, returns, purchase orders, multi-shop (`shop_id`).
