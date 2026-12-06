import { query, withTransaction, PG_UNIQUE_VIOLATION } from "../db/index.js";
import { notFound, conflict, badRequest } from "../utils/errors.js";

// Every function takes shopId first and scopes EVERY statement by it. A foreign id is indistinguishable
// from a missing one (404). ILIKE (not LIKE): Postgres LIKE is case-SENSITIVE, unlike SQLite's default —
// using plain LIKE here would have silently broken search on anything but exact case.

export const list = async (shopId, q = "") => {
  const like = `%${q}%`;
  const { rows } = await query(
    "SELECT * FROM products WHERE shop_id=$1 AND (name ILIKE $2 OR sku ILIKE $2 OR category ILIKE $2) ORDER BY name",
    [shopId, like]
  );
  return rows;
};

export const get = async (shopId, id) => {
  const { rows } = await query("SELECT * FROM products WHERE id=$1 AND shop_id=$2", [id, shopId]);
  if (!rows[0]) throw notFound("Product not found");
  return rows[0];
};

export const create = (shopId, d, userId) =>
  withTransaction(async (db) => {
    let row;
    try {
      const r = await db.query(
        `INSERT INTO products(shop_id,sku,name,category,cost_paise,price_paise,stock,reorder_level)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [shopId, d.sku, d.name, d.category, d.cost_paise, d.price_paise, d.stock, d.reorder_level]
      );
      row = r.rows[0];
    } catch (e) {
      if (e.code === PG_UNIQUE_VIOLATION) throw conflict("SKU already exists");
      throw e;
    }
    if (d.stock > 0)
      await db.query(
        "INSERT INTO stock_movements(shop_id,product_id,delta,reason,created_by) VALUES($1,$2,$3,'opening',$4)",
        [shopId, row.id, d.stock, userId ?? null]
      );
    return row;
  });

export const update = async (shopId, id, d) => {
  const { rows } = await query(
    `UPDATE products SET name=$1,category=$2,cost_paise=$3,price_paise=$4,reorder_level=$5
     WHERE id=$6 AND shop_id=$7 RETURNING *`,
    [d.name, d.category, d.cost_paise, d.price_paise, d.reorder_level, id, shopId]
  );
  if (!rows[0]) throw notFound("Product not found");
  return rows[0];
};

export const remove = (shopId, id) =>
  withTransaction(async (db) => {
    const got = await db.query("SELECT 1 FROM products WHERE id=$1 AND shop_id=$2", [id, shopId]);
    if (!got.rows[0]) throw notFound("Product not found");
    const used = await db.query("SELECT 1 FROM sale_items WHERE product_id=$1 LIMIT 1", [id]);
    if (used.rows[0]) throw conflict("Product has sales history; cannot delete");
    await db.query("DELETE FROM stock_movements WHERE product_id=$1 AND shop_id=$2", [id, shopId]);
    await db.query("DELETE FROM products WHERE id=$1 AND shop_id=$2", [id, shopId]);
  });

// Atomic conditional update: no read-then-write gap. Same statement shape as the SQLite version —
// this pattern was written Postgres-safe from the start.
export const adjustStock = (shopId, id, delta, reason, userId) =>
  withTransaction(async (db) => {
    const r = await db.query(
      "UPDATE products SET stock = stock + $1 WHERE id = $2 AND shop_id = $3 AND stock + $1 >= 0 RETURNING *",
      [delta, id, shopId]
    );
    if (!r.rows[0]) {
      const got = await db.query("SELECT 1 FROM products WHERE id=$1 AND shop_id=$2", [id, shopId]);
      if (!got.rows[0]) throw notFound("Product not found");
      throw badRequest("Stock cannot go negative");
    }
    await db.query(
      "INSERT INTO stock_movements(shop_id,product_id,delta,reason,created_by) VALUES($1,$2,$3,$4,$5)",
      [shopId, id, delta, reason || (delta > 0 ? "restock" : "adjustment"), userId ?? null]
    );
    return r.rows[0];
  });

export const lowStock = async (shopId) => {
  const { rows } = await query("SELECT * FROM products WHERE shop_id=$1 AND stock <= reorder_level ORDER BY stock ASC", [shopId]);
  return rows;
};

export const movements = async (shopId, id) => {
  const got = await query("SELECT 1 FROM products WHERE id=$1 AND shop_id=$2", [id, shopId]);
  if (!got.rows[0]) throw notFound("Product not found");
  const { rows } = await query(
    "SELECT * FROM stock_movements WHERE product_id=$1 AND shop_id=$2 ORDER BY id DESC LIMIT 100", [id, shopId]
  );
  return rows;
};
