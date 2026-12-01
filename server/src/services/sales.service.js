import db from "../db/index.js";
import { config } from "../config/index.js";
import { badRequest, conflict, notFound } from "../utils/errors.js";

const detail = (shopId, id) => {
  const sale = db.prepare("SELECT * FROM sales WHERE id=? AND shop_id=?").get(id, shopId);
  if (!sale) return null;
  sale.items = db.prepare(
    "SELECT si.*, p.name, p.sku FROM sale_items si JOIN products p ON p.id=si.product_id WHERE si.sale_id=?"
  ).all(id);
  return sale;
};

export const get = (shopId, id) => {
  const s = detail(shopId, id);
  if (!s) throw notFound("Sale not found");
  return s;
};

/**
 * Atomic, tenant-scoped checkout. A product id from another shop is treated as not found,
 * so a crafted cart cannot sell (or even probe) another tenant's stock.
 */
export const create = (shopId, { customer, items, idempotencyKey }, userId) => {
  if (idempotencyKey) {
    const prev = db.prepare("SELECT id FROM sales WHERE shop_id=? AND idempotency_key=?").get(shopId, idempotencyKey);
    if (prev) return { sale: detail(shopId, prev.id), replay: true };
  }

  const id = db.transaction(() => {
    const merged = new Map();
    for (const i of items) merged.set(i.product_id, (merged.get(i.product_id) || 0) + i.qty);

    const getP = db.prepare("SELECT * FROM products WHERE id=? AND shop_id=?");
    const dec = db.prepare("UPDATE products SET stock = stock - ? WHERE id = ? AND shop_id = ? AND stock >= ?");
    const lines = [];
    let total = 0, profit = 0;

    for (const [pid, qty] of merged) {
      const p = getP.get(pid, shopId);
      if (!p) throw notFound(`Product ${pid} not found`);
      if (!dec.run(qty, pid, shopId, qty).changes)
        throw conflict(`Insufficient stock for ${p.name} (have ${p.stock}, need ${qty})`, { product_id: pid, available: p.stock, requested: qty });
      total += p.price_paise * qty;
      profit += (p.price_paise - p.cost_paise) * qty;
      lines.push({ p, qty });
    }
    if (!lines.length) throw badRequest("Cart is empty");

    // Per-shop sequence: invoice numbers restart for each tenant.
    // Next number = highest existing sequence in THIS shop + 1 (COUNT would reuse a number after any deletion).
    const last = db.prepare("SELECT invoice_no FROM sales WHERE shop_id=? ORDER BY id DESC LIMIT 1").get(shopId);
    const seq = last ? (parseInt(last.invoice_no.split("-").pop(), 10) || 0) + 1 : 1;
    const invoice_no = `${config.shop.invoicePrefix}-${new Date().getFullYear()}-${String(seq).padStart(5, "0")}`;
    const sale = db.prepare(
      "INSERT INTO sales(shop_id,invoice_no,customer,total_paise,profit_paise,idempotency_key,created_by) VALUES(?,?,?,?,?,?,?)"
    ).run(shopId, invoice_no, customer || "Walk-in", total, profit, idempotencyKey ?? null, userId ?? null);

    const insItem = db.prepare("INSERT INTO sale_items(sale_id,product_id,qty,unit_price_paise,unit_cost_paise) VALUES(?,?,?,?,?)");
    const mov = db.prepare("INSERT INTO stock_movements(shop_id,product_id,delta,reason,ref,created_by) VALUES(?,?,?,?,?,?)");
    for (const { p, qty } of lines) {
      insItem.run(sale.lastInsertRowid, p.id, qty, p.price_paise, p.cost_paise);
      mov.run(shopId, p.id, -qty, "sale", invoice_no, userId ?? null);
    }
    return sale.lastInsertRowid;
  })();

  return { sale: detail(shopId, id), replay: false };
};

export const list = (shopId, { limit, before, from, to }) => {
  const where = ["shop_id = ?"], args = [shopId];
  if (before) { where.push("id < ?"); args.push(before); }
  if (from) { where.push("date(created_at) >= date(?)"); args.push(from); }
  if (to) { where.push("date(created_at) <= date(?)"); args.push(to); }
  const rows = db.prepare(`SELECT * FROM sales WHERE ${where.join(" AND ")} ORDER BY id DESC LIMIT ?`).all(...args, limit + 1);
  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  return { data, nextCursor: hasMore ? data[data.length - 1].id : null };
};
