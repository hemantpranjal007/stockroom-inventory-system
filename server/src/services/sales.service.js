import { query, withTransaction, PG_UNIQUE_VIOLATION } from "../db/index.js";
import { config } from "../config/index.js";
import { badRequest, conflict, notFound } from "../utils/errors.js";

const detail = async (queryFn, shopId, id) => {
  const s = await queryFn("SELECT * FROM sales WHERE id=$1 AND shop_id=$2", [id, shopId]);
  const sale = s.rows[0];
  if (!sale) return null;
  const items = await queryFn(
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
 * Idempotency: always attempts the transaction and catches the UNIQUE(shop_id, idempotency_key)
 * violation — whichever concurrent request loses the race gets rolled back and returns the winner's
 * sale as a replay.
 *
 * Race conditions fixed:
 *  1. Invoice number: we upsert a row into shop_invoice_seq and lock it with SELECT FOR UPDATE inside
 *     the transaction. Only one transaction per shop can hold that lock at a time, so concurrent
 *     checkouts always get a distinct, increasing sequence number.
 *  2. Deadlock: products are locked (via UPDATE) in ascending id order. Two transactions touching the
 *     same products in opposite orders would otherwise deadlock in Postgres; sorting eliminates that.
 */
export const create = async (shopId, { customer, items, idempotencyKey }, userId) => {
  try {
    const id = await withTransaction(async (db) => {
      const merged = new Map();
      for (const i of items) merged.set(i.product_id, (merged.get(i.product_id) || 0) + i.qty);

      // Sort product ids ascending to prevent deadlocks when two concurrent transactions
      // process overlapping carts in different orders.
      const sortedEntries = [...merged.entries()].sort(([a], [b]) => a - b);

      const lines = [];
      let total = 0, profit = 0;
      for (const [pid, qty] of sortedEntries) {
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

      // Per-shop invoice sequence: upsert the counter row (initializing from any pre-existing/seeded
      // sales for the current prefix/year if no row exists yet), then lock it and increment atomically.
      // SELECT FOR UPDATE serialises concurrent checkouts in the same shop so each one sees the
      // incremented value from the previous one.
      const year = new Date().getFullYear();
      const invoicePrefix = `${config.shop.invoicePrefix}-${year}-`;
      await db.query(
        `INSERT INTO shop_invoice_seq(shop_id, last_seq)
         SELECT $1, COALESCE(MAX(
           CASE
             WHEN LEFT(invoice_no, char_length($2)) = $2
              AND substring(invoice_no FROM char_length($2) + 1) ~ '^[0-9]{1,9}$'
             THEN substring(invoice_no FROM char_length($2) + 1)::integer
           END
         ), 0)
         FROM sales WHERE shop_id = $1
         ON CONFLICT (shop_id) DO NOTHING`,
        [shopId, invoicePrefix]
      );
      const seqRow = (await db.query(
        "SELECT last_seq FROM shop_invoice_seq WHERE shop_id=$1 FOR UPDATE",
        [shopId]
      )).rows[0];
      const seq = seqRow.last_seq + 1;
      await db.query("UPDATE shop_invoice_seq SET last_seq=$1 WHERE shop_id=$2", [seq, shopId]);
      const invoice_no = `${invoicePrefix}${String(seq).padStart(5, "0")}`;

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
