# Architecture

## ER diagram
```mermaid
erDiagram
    SHOPS ||--o{ USERS : "owns"
    SHOPS ||--o{ PRODUCTS : "owns"
    SHOPS ||--o{ SALES : "owns"
    SHOPS ||--o{ STOCK_MOVEMENTS : "owns"
    SHOPS ||--o| SHOP_INVOICE_SEQ : "has"
    USERS ||--o{ SALES : "created_by"
    USERS ||--o{ STOCK_MOVEMENTS : "created_by"
    PRODUCTS ||--o{ SALE_ITEMS : "sold as"
    PRODUCTS ||--o{ STOCK_MOVEMENTS : "audited by"
    SALES ||--|{ SALE_ITEMS : contains

    SHOPS { int id PK
            text name
            text invite_code UK
            timestamptz created_at }
    USERS { int id PK
            int shop_id FK
            text username "UNIQUE(shop_id, username)"
            text password_hash "bcrypt"
            text role "admin|staff" }
    PRODUCTS { int id PK
               int shop_id FK
               text sku "UNIQUE(shop_id, sku)"
               text name
               text category
               int cost_paise "CHECK >= 0"
               int price_paise "CHECK >= 0"
               int stock "CHECK >= 0"
               int reorder_level }
    SHOP_INVOICE_SEQ { int shop_id PK_FK
                       int last_seq "locked SELECT FOR UPDATE" }
    SALES { int id PK
            int shop_id FK
            text invoice_no "UNIQUE(shop_id, invoice_no)"
            text customer
            int total_paise
            int profit_paise
            text idempotency_key "UNIQUE(shop_id, idempotency_key)"
            int created_by FK }
    SALE_ITEMS { int id PK
                 int sale_id FK
                 int product_id FK
                 int qty "CHECK > 0"
                 int unit_price_paise "snapshot"
                 int unit_cost_paise "snapshot" }
    STOCK_MOVEMENTS { int id PK
                      int shop_id FK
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
    S --> D[("db/ Postgres")]
    S --> P["PDFKit"]
```
`routes` know HTTP; `services` know business rules and transactions; neither the DB nor PDF code leaks upward.

## Multi-tenancy
Every user belongs to exactly one shop (`shop_id` on the `users` table, carried in the JWT claims). Every product, sale, stock movement and invoice sequence is scoped to that `shop_id`. Route handlers never accept a shop identifier from the request body or query string — it always comes from the verified JWT, so a crafted request cannot cross tenant boundaries.

Shops are created on signup (no-invite-code path). Staff join an existing shop by supplying the admin's invite code. Admins can rotate the invite code at any time, invalidating outstanding invitations.

## Checkout
```mermaid
sequenceDiagram
    participant C as Client
    participant S as sales.service.create
    participant D as DB (one transaction)
    C->>S: items + idempotencyKey
    S->>D: BEGIN
    note over S,D: products sorted by id asc to prevent deadlocks
    loop each merged line (sorted by product_id)
        S->>D: UPDATE stock = stock - q WHERE stock >= q
        alt 0 rows changed
            S-->>D: throw -> ROLLBACK
            S-->>C: 409 {product_id, available, requested}
        end
    end
    S->>D: UPSERT shop_invoice_seq, SELECT FOR UPDATE
    S->>D: UPDATE last_seq = last_seq + 1
    S->>D: INSERT sale, items (price snapshot), movements
    S->>D: COMMIT
    S-->>C: 201 sale
    note over S,D: on UNIQUE(shop_id, idempotency_key) violation,<br/>ROLLBACK and return original sale as 200 replay
```

## Authorization matrix
| Action | staff | admin |
|---|---|---|
| View products, low stock, dashboard, sales | yes | yes |
| Create sale, download invoice | yes | yes |
| Create/edit/delete product, adjust stock | no (403) | yes |
| Manage users | no (403) | yes |

## Login rate limiting
`/auth/login` and `/auth/signup` share a rate limiter: 10 requests per 60-second window per IP (implemented in `middleware/rateLimit.js`, applied in `routes/index.js`).

## API
All under `/api`, JSON, `Authorization: Bearer <jwt>` except login and `/healthz`. Money fields end in `_paise`.

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/signup` | `{username,password,shopName?}` creates shop + admin; `{username,password,inviteCode}` joins as staff |
| POST | `/auth/login` | `{username,password}` → `{token,user,shop}` |
| GET | `/auth/me` | current user + shop |
| GET/POST | `/users` | admin only |
| POST | `/shop/invite/rotate` | admin only |
| GET | `/products?q=` | |
| POST/PUT/DELETE | `/products[/:id]` | admin; delete blocked if sales exist |
| POST | `/products/:id/stock` | admin; `{delta,reason}`, never below 0 |
| GET | `/products/:id/movements` | ledger |
| GET | `/low-stock` | |
| POST | `/sales` | `{customer?,items[],idempotencyKey?}` |
| GET | `/sales?limit&before&from&to` | `{data,nextCursor}` |
| GET | `/sales/:id` | |
| GET | `/sales/:id/invoice` | PDF; also accepts `?token=` for browser "open in new tab" |
| GET | `/dashboard?days=14` | KPIs, trend, top 5, categories |
