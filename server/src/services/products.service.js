import db from "../db/index.js";
import { notFound, conflict, badRequest } from "../utils/errors.js";

// Every function takes shopId first and scopes EVERY statement by it. A foreign id is indistinguishable from a missing one (404).

export const list = (shopId, q = "") => {
  const like = `%${q}%`;
  return db.prepare("SELECT * FROM products WHERE shop_id=? AND (name LIKE ? OR sku LIKE ? OR category LIKE ?) ORDER BY name")
    .all(shopId, like, like, like);
};

export const get = (shopId, id) => {
  const p = db.prepare("SELECT * FROM products WHERE id=? AND shop_id=?").get(id, shopId);
  if (!p) throw notFound("Product not found");
  return p;
};

export const create = (shopId, d, userId) =>
  db.transaction(() => {
    if (db.prepare("SELECT 1 FROM products WHERE shop_id=? AND sku=?").get(shopId, d.sku)) throw conflict("SKU already exists");
    const r = db.prepare(
      "INSERT INTO products(shop_id,sku,name,category,cost_paise,price_paise,stock,reorder_level) VALUES(?,?,?,?,?,?,?,?)"
    ).run(shopId, d.sku, d.name, d.category, d.cost_paise, d.price_paise, d.stock, d.reorder_level);
    if (d.stock > 0)
      db.prepare("INSERT INTO stock_movements(shop_id,product_id,delta,reason,created_by) VALUES(?,?,?,?,?)")
        .run(shopId, r.lastInsertRowid, d.stock, "opening", userId ?? null);
    return get(shopId, r.lastInsertRowid);
  })();

export const update = (shopId, id, d) => {
  const r = db.prepare(
    "UPDATE products SET name=?,category=?,cost_paise=?,price_paise=?,reorder_level=? WHERE id=? AND shop_id=?"
  ).run(d.name, d.category, d.cost_paise, d.price_paise, d.reorder_level, id, shopId);
  if (!r.changes) throw notFound("Product not found");
  return get(shopId, id);
};

export const remove = (shopId, id) => {
  get(shopId, id);
  if (db.prepare("SELECT 1 FROM sale_items WHERE product_id=? LIMIT 1").get(id))
    throw conflict("Product has sales history; cannot delete");
  db.transaction(() => {
    db.prepare("DELETE FROM stock_movements WHERE product_id=? AND shop_id=?").run(id, shopId);
    db.prepare("DELETE FROM products WHERE id=? AND shop_id=?").run(id, shopId);
  })();
};

// Atomic conditional update: no read-then-write gap.
export const adjustStock = (shopId, id, delta, reason, userId) =>
  db.transaction(() => {
    const r = db.prepare("UPDATE products SET stock = stock + ? WHERE id = ? AND shop_id = ? AND stock + ? >= 0")
      .run(delta, id, shopId, delta);
    if (!r.changes) {
      get(shopId, id); // 404 if missing or foreign
      throw badRequest("Stock cannot go negative");
    }
    db.prepare("INSERT INTO stock_movements(shop_id,product_id,delta,reason,created_by) VALUES(?,?,?,?,?)")
      .run(shopId, id, delta, reason || (delta > 0 ? "restock" : "adjustment"), userId ?? null);
    return get(shopId, id);
  })();

export const lowStock = (shopId) =>
  db.prepare("SELECT * FROM products WHERE shop_id=? AND stock <= reorder_level ORDER BY stock ASC").all(shopId);

export const movements = (shopId, id) => {
  get(shopId, id);
  return db.prepare("SELECT * FROM stock_movements WHERE product_id=? AND shop_id=? ORDER BY id DESC LIMIT 100").all(id, shopId);
};
