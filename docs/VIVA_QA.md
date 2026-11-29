# Viva / interview prep

**Why SQLite over Postgres?**
Zero-ops, single file, ACID, and enough for a single-shop workload. Trade-off: one writer, no horizontal scaling. Migration path: the SQL is plain; swap the driver and wrap transactions in `BEGIN ... FOR UPDATE`.

**How do you prevent overselling?**
Three layers: (1) UI caps qty at displayed stock, (2) server re-checks inside a transaction and rolls back on any short line, (3) `CHECK(stock >= 0)` makes the DB reject it regardless of app bugs. UI is convenience; the server and DB are the guarantee.

**What if two cashiers sell the last unit at the same time?**
In one Node process the synchronous driver serializes them: the second sees stock 0 and gets 409. Across multiple processes/instances on Postgres you'd need `SELECT ... FOR UPDATE` or an atomic `UPDATE ... SET stock = stock - ? WHERE stock >= ?` and check `rowsAffected`.

**Why store unit_price on sale_items?**
Prices change; invoices and profit reports must not. It's the standard snapshot pattern.

**Why both `products.stock` and `stock_movements`?**
Ledger gives audit and reconciliation; the column gives O(1) reads. Integrity check: `stock = SUM(delta)`.

**Why is money a float here? Is that a bug?**
It's a known shortcut: rounding to 2dp at the edge. Production should store integer minor units (paise) to avoid binary float drift.

**What's missing for production?**
Auth/RBAC, input schema validation (zod), pagination on sales, backups, rate limiting, soft-delete for products, returns/refunds, GST handling.

**Time complexity of the dashboard?**
Aggregations are O(n) over sales in range; `idx_sales_date` bounds the trend query. At scale: pre-aggregate daily rollups.

**How would you add purchase orders?**
`suppliers`, `purchase_orders`, `po_items`; receiving a PO runs one transaction that inserts `stock_movements(reason='restock', ref=po_no)` and increments `products.stock`, same pattern as checkout.
