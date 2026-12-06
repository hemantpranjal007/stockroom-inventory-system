import { query, withTransaction, PG_UNIQUE_VIOLATION } from "../db/index.js";
import { config } from "../config/index.js";
import { badRequest, conflict, notFound } from "../utils/errors.js";

const detail = async (db, shopId, id) => {
  const s = await db.query("SELECT * FROM sales WHERE id=$1 AND shop_id=$2", [id, shopId]);
  const sale = s.rows[0];
  if (!sale) return null;
  const items = await db.query(
    "SELECT si.*, p.name, p.sku FROM sale_items si JOIN products p ON p.id=si.product_id WHERE si.sale_id=$1",
    [id]
  );
  sale.items = items.rows;
  return sale;
};

export const get = async (shopId, id) => {
  const s = await detail(query, shopId, id);
  if (!s) throw notFound("Sale not found");
  return s;
};

/**
 * Atomic, tenant-scoped checkout. A product id from another shop is treated as not found, so a crafted
 * cart cannot sell (or even probe) another tenant's stock.
 *
 * Idempotency: SQLite's single-process lock made a "check, then insert" sequence effectively atomic by
 * accident. Postgres has real concurrent connections, so that same sequence has a genuine race — two
 * simultaneous requests with the same key could both pass the pre-check. Instead, this version always
 * attempts the transaction and catches the UNIQUE(shop_id, idempotency_key) violation: whichever request
 * loses the race gets its work rolled back and returns the WINNER's sale as a replay, which is the
 * correct idempotent behaviour, not just the common case.
 */
export const create = async (shopId, { customer, items, idempotencyKey }, userId) => {
  try {
    const id = await withTransaction(async (db) => {
      const merged = new Map();
      for (const i of items) merged.set(i.product_id, (merged.get(i.product_id) || 0) + i.qty);

      const lines = [];
      let total = 0, profit = 0;
      for (const [pid, qty] of merged) {
        const p = (await db.query("SELECT * FROM products WHERE id=$1 AND shop_id=$2", [pid, shopId])).rows[0];
        if (!p) throw notFound(`Product ${pid} not found`);
        const dec = await db.query(
          "UPDATE products SET stock = stock - $1 WHERE id = $2 AND shop_id = $3 AND stock >= $1",
          [qty, pid, shopId]
        );
        if (!dec.rowCount)
          throw conflict(`Insufficient stock for ${p.name} (have ${p.stock}, need ${qty})`, { product_id: pid, available: p.stock, requested: qty });
        total += p.price_paise * qty;
        profit += (p.price_paise - p.cost_paise) * qty;
        lines.push({ p, qty });
      }
      if (!lines.length) throw badRequest("Cart is empty");

      // Per-shop sequence: invoice numbers restart for each tenant. Next number = highest existing
      // sequence in THIS shop + 1 (COUNT would reuse a number after any deletion).
      const last = (await db.query("SELECT invoice_no FROM sales WHERE shop_id=$1 ORDER BY id DESC LIMIT 1", [shopId])).rows[0];
      const seq = last ? (parseInt(last.invoice_no.split("-").pop(), 10) || 0) + 1 : 1;
      const invoice_no = `${config.shop.invoicePrefix}-${new Date().getFullYear()}-${String(seq).padStart(5, "0")}`;

      const sale = (await db.query(
        `INSERT INTO sales(shop_id,invoice_no,customer,total_paise,profit_paise,idempotency_key,created_by)
         VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [shopId, invoice_no, customer || "Walk-in", total, profit, idempotencyKey ?? null, userId ?? null]
      )).rows[0];

      for (const { p, qty } of lines) {
        await db.query(
          "INSERT INTO sale_items(sale_id,product_id,qty,unit_price_paise,unit_cost_paise) VALUES($1,$2,$3,$4,$5)",
          [sale.id, p.id, qty, p.price_paise, p.cost_paise]
        );
        await db.query(
          "INSERT INTO stock_movements(shop_id,product_id,delta,reason,ref,created_by) VALUES($1,$2,$3,'sale',$4,$5)",
          [shopId, p.id, -qty, invoice_no, userId ?? null]
        );
      }
      return sale.id;
    });
    return { sale: await get(shopId, id), replay: false };
  } catch (e) {
    if (e.code === PG_UNIQUE_VIOLATION && idempotencyKey) {
      const { rows } = await query("SELECT id FROM sales WHERE shop_id=$1 AND idempotency_key=$2", [shopId, idempotencyKey]);
      if (rows[0]) return { sale: await get(shopId, rows[0].id), replay: true };
    }
    throw e;
  }
};

export const list = async (shopId, { limit, before, from, to }) => {
  const where = ["shop_id = $1"], args = [shopId];
  if (before) { args.push(before); where.push(`id < $${args.length}`); }
  if (from) { args.push(from); where.push(`created_at::date >= $${args.length}::date`); }
  if (to) { args.push(to); where.push(`created_at::date <= $${args.length}::date`); }
  args.push(limit + 1);
  const { rows } = await query(
    `SELECT * FROM sales WHERE ${where.join(" AND ")} ORDER BY id DESC LIMIT $${args.length}`, args
  );
  const hasMore = rows.length > limit;
  const data = hasMore ? rows.slice(0, limit) : rows;
  return { data, nextCursor: hasMore ? data[data.length - 1].id : null };
};
