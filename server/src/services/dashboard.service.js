import { query } from "../db/index.js";

// date('now', '-N days') -> CURRENT_DATE - (N || ' days')::interval. date(col) -> col::date.
// GROUP BY/ORDER BY on the SELECT-list alias (d, name) is a Postgres extension; intentional here.
export const summary = async (shopId, days = 14) => {
  const one = async (q, params) => (await query(q, params)).rows[0];
  const all = async (q, params) => (await query(q, params)).rows;

  const [revenue, profit, orders, stockValue, lowStock, products] = await Promise.all([
    one("SELECT COALESCE(SUM(total_paise),0)::bigint v FROM sales WHERE shop_id=$1", [shopId]),
    one("SELECT COALESCE(SUM(profit_paise),0)::bigint v FROM sales WHERE shop_id=$1", [shopId]),
    one("SELECT COUNT(*) v FROM sales WHERE shop_id=$1", [shopId]),
    one("SELECT COALESCE(SUM(stock*cost_paise),0)::bigint v FROM products WHERE shop_id=$1", [shopId]),
    one("SELECT COUNT(*) v FROM products WHERE shop_id=$1 AND stock<=reorder_level", [shopId]),
    one("SELECT COUNT(*) v FROM products WHERE shop_id=$1", [shopId]),
  ]);

  const trend = await all(
    `SELECT created_at::date::text d, SUM(total_paise)::bigint revenue_paise, SUM(profit_paise)::bigint profit_paise
     FROM sales WHERE shop_id=$1 AND created_at >= CURRENT_DATE - ($2 * INTERVAL '1 day')
     GROUP BY d ORDER BY d`, [shopId, days - 1]);
  const topProducts = await all(
    `SELECT p.name, SUM(si.qty)::bigint qty, SUM(si.qty*si.unit_price_paise)::bigint revenue_paise
     FROM sale_items si JOIN sales s ON s.id=si.sale_id JOIN products p ON p.id=si.product_id
     WHERE s.shop_id=$1 GROUP BY p.id, p.name ORDER BY revenue_paise DESC LIMIT 5`, [shopId]);
  const byCategory = await all(
    `SELECT p.category name, SUM(si.qty*si.unit_price_paise)::bigint value_paise
     FROM sale_items si JOIN sales s ON s.id=si.sale_id JOIN products p ON p.id=si.product_id
     WHERE s.shop_id=$1 GROUP BY p.category`, [shopId]);

  // bigint/count come back as strings from pg (safe-by-default for values beyond JS's safe integer range).
  // These sums are rupees-scale, never close to that range, so Number() is lossless here.
  const n = (v) => Number(v);
  return {
    kpis: {
      revenue_paise: n(revenue.v), profit_paise: n(profit.v), orders: n(orders.v),
      stock_value_paise: n(stockValue.v), low_stock: n(lowStock.v), products: n(products.v),
    },
    trend: trend.map((t) => ({ d: t.d, revenue_paise: n(t.revenue_paise), profit_paise: n(t.profit_paise) })),
    topProducts: topProducts.map((t) => ({ name: t.name, qty: n(t.qty), revenue_paise: n(t.revenue_paise) })),
    byCategory: byCategory.map((c) => ({ name: c.name, value_paise: n(c.value_paise) })),
  };
};
