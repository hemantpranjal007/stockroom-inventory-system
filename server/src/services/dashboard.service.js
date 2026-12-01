import db from "../db/index.js";

export const summary = (shopId, days = 14) => {
  const one = (q, ...a) => db.prepare(q).get(...a);
  const all = (q, ...a) => db.prepare(q).all(...a);
  return {
    kpis: {
      revenue_paise: one("SELECT COALESCE(SUM(total_paise),0) v FROM sales WHERE shop_id=?", shopId).v,
      profit_paise: one("SELECT COALESCE(SUM(profit_paise),0) v FROM sales WHERE shop_id=?", shopId).v,
      orders: one("SELECT COUNT(*) v FROM sales WHERE shop_id=?", shopId).v,
      stock_value_paise: one("SELECT COALESCE(SUM(stock*cost_paise),0) v FROM products WHERE shop_id=?", shopId).v,
      low_stock: one("SELECT COUNT(*) v FROM products WHERE shop_id=? AND stock<=reorder_level", shopId).v,
      products: one("SELECT COUNT(*) v FROM products WHERE shop_id=?", shopId).v,
    },
    trend: all(
      `SELECT date(created_at) d, SUM(total_paise) revenue_paise, SUM(profit_paise) profit_paise
       FROM sales WHERE shop_id=? AND created_at >= date('now', ?) GROUP BY d ORDER BY d`, shopId, `-${days - 1} days`),
    topProducts: all(
      `SELECT p.name, SUM(si.qty) qty, SUM(si.qty*si.unit_price_paise) revenue_paise
       FROM sale_items si JOIN sales s ON s.id=si.sale_id JOIN products p ON p.id=si.product_id
       WHERE s.shop_id=? GROUP BY p.id ORDER BY revenue_paise DESC LIMIT 5`, shopId),
    byCategory: all(
      `SELECT p.category name, SUM(si.qty*si.unit_price_paise) value_paise
       FROM sale_items si JOIN sales s ON s.id=si.sale_id JOIN products p ON p.id=si.product_id
       WHERE s.shop_id=? GROUP BY p.category`, shopId),
  };
};
