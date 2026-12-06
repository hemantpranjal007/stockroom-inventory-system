// Postgres DDL. Money stays INTEGER paise. Every tenant table carries shop_id; uniqueness is per shop.
// GROUP BY/ORDER BY on a SELECT-list alias (used in dashboard.service.js) is a Postgres extension, not
// standard SQL — intentional, since this schema targets Postgres only (no SQLite compatibility kept).
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS shops(
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  invite_code TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','staff')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(shop_id, username)
);
-- Per-shop invoice sequence counter. The row is locked with SELECT FOR UPDATE inside the checkout
-- transaction so concurrent checkouts in the same shop always get distinct, monotonically increasing
-- invoice numbers without a race condition.
CREATE TABLE IF NOT EXISTS shop_invoice_seq(
  shop_id INTEGER PRIMARY KEY REFERENCES shops(id) ON DELETE CASCADE,
  last_seq INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS products(
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  cost_paise INTEGER NOT NULL CHECK(cost_paise >= 0),
  price_paise INTEGER NOT NULL CHECK(price_paise >= 0),
  stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
  reorder_level INTEGER NOT NULL DEFAULT 5 CHECK(reorder_level >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(shop_id, sku)
);
CREATE TABLE IF NOT EXISTS sales(
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  invoice_no TEXT NOT NULL,
  customer TEXT,
  total_paise INTEGER NOT NULL,
  profit_paise INTEGER NOT NULL,
  idempotency_key TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(shop_id, invoice_no),
  UNIQUE(shop_id, idempotency_key)
);
CREATE TABLE IF NOT EXISTS sale_items(
  id SERIAL PRIMARY KEY,
  sale_id INTEGER NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  qty INTEGER NOT NULL CHECK(qty > 0),
  unit_price_paise INTEGER NOT NULL,
  unit_cost_paise INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS stock_movements(
  id SERIAL PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  ref TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_users_shop ON users(shop_id);
CREATE INDEX IF NOT EXISTS idx_products_shop ON products(shop_id);
CREATE INDEX IF NOT EXISTS idx_sales_shop_date ON sales(shop_id, created_at);
CREATE INDEX IF NOT EXISTS idx_items_sale ON sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_mov_product ON stock_movements(product_id);
`;
