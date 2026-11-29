# Architecture

## ER diagram

```mermaid
erDiagram
    PRODUCTS ||--o{ SALE_ITEMS : "sold as"
    PRODUCTS ||--o{ STOCK_MOVEMENTS : "audited by"
    SALES ||--|{ SALE_ITEMS : contains

    PRODUCTS {
        int id PK
        text sku UK
        text name
        text category
        real cost_price "CHECK >= 0"
        real price "CHECK >= 0"
        int stock "CHECK >= 0"
        int reorder_level
        text created_at
    }
    SALES {
        int id PK
        text invoice_no UK
        text customer
        real total
        real profit
        text created_at "indexed"
    }
    SALE_ITEMS {
        int id PK
        int sale_id FK
        int product_id FK
        int qty "CHECK > 0"
        real unit_price "snapshot"
        real unit_cost "snapshot"
    }
    STOCK_MOVEMENTS {
        int id PK
        int product_id FK
        int delta "+in / -out"
        text reason "opening|restock|adjustment|sale"
        text ref "invoice_no for sales"
        text created_at
    }
```

**Design decisions**
- `sale_items.unit_price/unit_cost` are snapshots. Editing a product's price later must not rewrite history or profit.
- `stock_movements` is an append-only ledger; `products.stock` is a denormalized running total. Invariant: `stock = SUM(delta)` per product (a good integrity check to add as a test/cron).
- `sales.total/profit` are denormalized so dashboard queries are single-table scans instead of joins.
- `ON DELETE CASCADE` on `sale_items`; products with sales history can't be deleted (API returns 409), so history never dangles.

## System

```mermaid
flowchart LR
    UI["React + Vite<br/>Dashboard / Products / Billing / Sales"] -- "fetch /api/*" --> API["Express routes"]
    API --> TX["better-sqlite3<br/>transactions"]
    TX --> DB[("SQLite file<br/>/data/inventory.db")]
    API --> PDF["PDFKit<br/>invoice stream"]
    API -. "static in prod" .-> UI
```

## Checkout flow (the part to explain in a viva)

```mermaid
sequenceDiagram
    participant C as Client
    participant A as POST /api/sales
    participant D as SQLite (1 transaction)
    C->>A: {customer, items[{product_id, qty}]}
    A->>D: BEGIN
    A->>A: merge duplicate lines, validate qty > 0
    loop each product
        A->>D: SELECT product
        alt stock < qty
            A-->>D: throw -> ROLLBACK
            A-->>C: 409 Insufficient stock
        end
    end
    A->>D: INSERT sale, sale_items (price/cost snapshot)
    A->>D: UPDATE stock = stock - qty
    A->>D: INSERT stock_movements (reason=sale, ref=invoice)
    A->>D: COMMIT
    A-->>C: 201 sale + items
```

Why it is safe: better-sqlite3 is synchronous and `db.transaction()` wraps everything in BEGIN/COMMIT, so the stock check and the decrement can't interleave with another request in the same process. The `CHECK(stock >= 0)` constraint is the second line of defence at the DB level.

## API

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/products?q=` | search by name/SKU/category |
| POST | `/api/products` | create (logs opening stock) |
| PUT | `/api/products/:id` | edit (SKU immutable) |
| DELETE | `/api/products/:id` | blocked if sales exist |
| POST | `/api/products/:id/stock` | `{delta, reason}` adjust, never below 0 |
| GET | `/api/low-stock` | stock <= reorder_level |
| POST | `/api/sales` | atomic checkout |
| GET | `/api/sales`, `/api/sales/:id` | history / detail |
| GET | `/api/sales/:id/invoice` | PDF |
| GET | `/api/dashboard` | KPIs, 14-day trend, top 5, category split |
| GET | `/healthz` | liveness |
