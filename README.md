# Stockroom: Inventory & Sales Management System

Full-stack inventory, billing and analytics app for a small shop or club store. React + Vite frontend, Express + SQLite backend, PDF invoices, one-container Docker deploy.

![CI](https://github.com/hemantpranjal007/stockroom-inventory-system/actions/workflows/ci.yml/badge.svg)

<!-- Add screenshots to docs/img/ then uncomment:
![Dashboard](docs/img/dashboard.png)
![Billing](docs/img/billing.png)
-->

## Features
- **Products**: CRUD, search by name/SKU/category, per-product reorder level
- **Stock ledger**: every change (opening, restock, adjustment, sale) is an append-only row in `stock_movements`
- **Billing**: cart to atomic checkout to PDF invoice
- **Low-stock alerts**: badge and banner when `stock <= reorder_level`
- **Dashboard**: revenue, profit, orders, stock value, 14-day trend, top products, category split

## Engineering decisions

| Problem | Decision |
|---|---|
| Overselling | Checkout runs in one DB transaction. Any short line rolls back the whole sale. `CHECK(stock >= 0)` is the DB-level backstop. |
| Duplicate cart lines | Merged by product before the stock check, so 3+3 against stock 5 cannot pass as two valid lines. |
| Price edits rewriting history | `sale_items` snapshots `unit_price` and `unit_cost`. |
| Auditability | `products.stock` is a running total; `stock_movements` is the ledger. Invariant: `stock = SUM(delta)`. |
| Dashboard speed | `sales.total/profit` denormalized; `idx_sales_date` bounds the trend query. |

Diagrams (ER, checkout sequence) and the API table: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Interview prep: [docs/VIVA_QA.md](docs/VIVA_QA.md).

## Quick start
Requires Node 20+.

```bash
# Terminal 1: API on :4000
cd server
npm install
npm run seed      # demo data: 10 products, 14 days of sales
npm start

# Terminal 2: UI on :5173 (proxies /api to :4000)
cd client
npm install
npm run dev
```

**Single-port mode** (what the Docker image does):
```bash
cd client && npm run build
cd ../server && npm start        # UI + API on http://localhost:4000
```

PowerShell 5.1 has no `&&`; run the commands on separate lines.

## Tests
```bash
cd server && npm test
```
17 API tests (Vitest + Supertest, in-memory SQLite): checkout math, atomic rollback, duplicate-line merge, oversell loop, price snapshot, validation, low-stock, invoice PDF, dashboard KPIs. CI runs them on every push (`.github/workflows/ci.yml`).

## Docker / deploy
```bash
docker compose up --build -d         # http://localhost:4000, data in the inv_data volume
```
Configs for Render (`render.yaml`) and Fly.io (`fly.toml`) are included. SQLite needs a **persistent volume**; serverless hosts will lose data. Keep to one instance.

Env vars: `PORT` (4000), `DB_PATH` (`/data/inventory.db`), `CORS_ORIGIN` (only if the UI is hosted separately).

## Project layout
```
server/  src/{db,index,seed}.js   test/api.test.js
client/  src/{App,api}.js(x)      pages/{Dashboard,Products,Billing,Sales}.jsx
docs/    ARCHITECTURE.md  VIVA_QA.md
```

## Known limitations (deliberate for a prototype)
- **No authentication.** Anyone with the URL can modify data. Add JWT + roles before exposing it.
- **Money is stored as REAL**, rounded to 2dp. Production should use integer minor units.
- **SQLite = single writer.** The check-then-decrement is safe in one process only. On Postgres use `UPDATE ... SET stock = stock - $1 WHERE id = $2 AND stock >= $1` and check the row count.
- No returns/refunds, pagination on sales (capped at 200), or input schema validation.
- No backups configured.

## Roadmap
Auth and roles, integer money, Zod validation, returns, purchase orders, multi-shop (`shop_id`), Postgres.
