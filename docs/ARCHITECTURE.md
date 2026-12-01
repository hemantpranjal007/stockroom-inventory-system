# Architecture

## ER diagram
```mermaid
erDiagram
    USERS ||--o{ SALES : "created_by"
    USERS ||--o{ STOCK_MOVEMENTS : "created_by"
    PRODUCTS ||--o{ SALE_ITEMS : "sold as"
    PRODUCTS ||--o{ STOCK_MOVEMENTS : "audited by"
    SALES ||--|{ SALE_ITEMS : contains

    USERS { int id PK
            text username UK
            text password_hash "bcrypt"
            text role "admin|staff" }
    PRODUCTS { int id PK
               text sku UK
               text name
               text category
               int cost_paise "CHECK >= 0"
               int price_paise "CHECK >= 0"
               int stock "CHECK >= 0"
               int reorder_level }
    SALES { int id PK
            text invoice_no UK
            text customer
            int total_paise
            int profit_paise
            text idempotency_key UK
            int created_by FK
            text created_at "indexed" }
    SALE_ITEMS { int id PK
                 int sale_id FK
                 int product_id FK
                 int qty "CHECK > 0"
                 int unit_price_paise "snapshot"
                 int unit_cost_paise "snapshot" }
    STOCK_MOVEMENTS { int id PK
                      int product_id FK
                      int delta
                      text reason "opening|restock|adjustment|sale"
                      text ref
                      int created_by FK }
```

## Layers
```mermaid
flowchart LR
    UI["React + Vite"] -- "Bearer JWT" --> R["routes/<br/>zod validate + authz"]
    R --> S["services/<br/>rules + transactions"]
    S --> D[("db/ SQLite")]
    S --> P["PDFKit"]
```
`routes` know HTTP; `services` know business rules and transactions; neither the DB nor PDF code leaks upward.

## Checkout
```mermaid
sequenceDiagram
    participant C as Client
    participant S as sales.service.create
    participant D as DB (one transaction)
    C->>S: items + idempotencyKey
    S->>D: key already used?
    alt replay
        D-->>C: 200 original sale (no new deduction)
    end
    S->>D: BEGIN
    loop each merged line
        S->>D: UPDATE stock = stock - q WHERE stock >= q
        alt 0 rows changed
            S-->>D: throw -> ROLLBACK
            S-->>C: 409 {product_id, available, requested}
        end
    end
    S->>D: INSERT sale, items (price snapshot), movements
    S->>D: COMMIT
    S-->>C: 201 sale
```

## Authorization matrix
| Action | staff | admin |
|---|---|---|
| View products, low stock, dashboard, sales | yes | yes |
| Create sale, download invoice | yes | yes |
| Create/edit/delete product, adjust stock | no (403) | yes |
| Manage users | no (403) | yes |

## API
All under `/api`, JSON, `Authorization: Bearer <jwt>` except login and `/healthz`. Money fields end in `_paise`.

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/login` | `{username,password}` -> `{token,user}` |
| GET | `/auth/me` | current user |
| GET/POST | `/users` | admin only |
| GET | `/products?q=` | |
| POST/PUT/DELETE | `/products[/:id]` | admin; delete blocked if sales exist |
| POST | `/products/:id/stock` | admin; `{delta,reason}`, never below 0 |
| GET | `/products/:id/movements` | ledger |
| GET | `/low-stock` | |
| POST | `/sales` | `{customer?,items[],idempotencyKey?}` |
| GET | `/sales?limit&before&from&to` | `{data,nextCursor}` |
| GET | `/sales/:id`, `/sales/:id/invoice` | PDF |
| GET | `/dashboard?days=14` | KPIs, trend, top 5, categories |
