// Run with: node src/db/seed.js (needs DATABASE_URL in the environment or server/.env).
import { pool, ready } from "./index.js";
import { signup, createUser } from "../services/auth.service.js";

const rs = (n) => Math.round(n * 100);
const CATALOGS = {
  tech: [
    ["KB-001","Mechanical Keyboard","Peripherals",1800,2999,25,8],["MS-002","Wireless Mouse","Peripherals",350,699,60,15],
    ["MN-003","24\" IPS Monitor","Displays",7200,9499,12,5],["HD-004","1TB NVMe SSD","Storage",3600,4799,18,6],
    ["HD-005","2TB External HDD","Storage",4100,5299,4,6],["CB-006","USB-C Cable 1m","Accessories",60,199,150,40],
    ["HS-007","Gaming Headset","Audio",1100,1899,9,10],["WC-008","1080p Webcam","Peripherals",900,1599,3,5],
    ["LP-009","Laptop Stand","Accessories",450,899,30,10],["SP-010","Bluetooth Speaker","Audio",1300,2199,14,6],
  ],
  cafe: [
    ["CF-001","Filter Coffee","Beverages",12,40,200,40],["TE-002","Masala Chai","Beverages",8,25,200,40],
    ["SW-003","Veg Sandwich","Snacks",30,80,40,12],["SM-004","Samosa","Snacks",9,20,60,20],
    ["CK-005","Choco Brownie","Desserts",28,70,8,10],["WT-006","Water Bottle 1L","Beverages",8,20,120,30],
  ],
};

const build = async (shopName, adminUser, staffUser, catalogKey) => {
  const a = await signup({ username: adminUser, password: "admin12345", shopName });
  const shopId = a.shop.id;
  const { rows: [{ invite_code: code }] } = await pool.query("SELECT invite_code FROM shops WHERE id=$1", [shopId]);
  await createUser(shopId, { username: staffUser, password: "staff12345", role: "staff" });

  const prods = [];
  for (const [sku, n, c, cost, price, stock, rl] of CATALOGS[catalogKey]) {
    const { rows } = await pool.query(
      `INSERT INTO products(shop_id,sku,name,category,cost_paise,price_paise,stock,reorder_level)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [shopId, sku, n, c, rs(cost), rs(price), stock, rl]
    );
    await pool.query("INSERT INTO stock_movements(shop_id,product_id,delta,reason,created_by) VALUES($1,$2,$3,'opening',$4)",
      [shopId, rows[0].id, stock, a.user.id]);
    prods.push(rows[0]);
  }

  let n = 0;
  for (let d = 13; d >= 0; d--) {
    for (let k = 0; k < 2 + Math.floor(Math.random() * 3); k++) {
      const picks = [...prods].sort(() => Math.random() - 0.5).slice(0, 1 + Math.floor(Math.random() * 3));
      let total = 0, profit = 0;
      const lines = picks.map((p) => { const q = 1 + Math.floor(Math.random() * 3); total += q * p.price_paise; profit += q * (p.price_paise - p.cost_paise); return [p, q]; });
      const ts = new Date(Date.now() - d * 864e5);
      const { rows: [sale] } = await pool.query(
        `INSERT INTO sales(shop_id,invoice_no,customer,total_paise,profit_paise,created_by,created_at) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [shopId, `INV-${new Date().getFullYear()}-${String(++n).padStart(5, "0")}`, ["Walk-in","Acme Corp","R. Sharma","Priya N."][n % 4], total, profit, a.user.id, ts]
      );
      for (const [p, q] of lines) {
        await pool.query("INSERT INTO sale_items(sale_id,product_id,qty,unit_price_paise,unit_cost_paise) VALUES($1,$2,$3,$4,$5)",
          [sale.id, p.id, q, p.price_paise, p.cost_paise]);
        await pool.query("UPDATE products SET stock=GREATEST(stock-$1,0) WHERE id=$2", [q, p.id]);
      }
    }
  }
  await pool.query(
    `INSERT INTO shop_invoice_seq(shop_id, last_seq) VALUES($1, $2)
     ON CONFLICT (shop_id) DO UPDATE SET last_seq = GREATEST(shop_invoice_seq.last_seq, EXCLUDED.last_seq)`,
    [shopId, n]
  );
  console.log(`  ${shopName}: ${CATALOGS[catalogKey].length} products, ${n} sales | ${adminUser}/admin12345  ${staffUser}/staff12345 | invite ${code}`);
};

try {
  await ready();
  // Explicit bottom-up delete, same order as the original SQLite seed. NOT relying on FK cascade:
  // sale_items.product_id and stock_movements.product_id reference products(id) with no ON DELETE
  // CASCADE, so a single `DELETE FROM shops` would depend on Postgres resolving the whole cascade
  // graph in one statement correctly -- plausible, but unverified here, so don't risk it.
  await pool.query("DELETE FROM sale_items");
  await pool.query("DELETE FROM sales");
  await pool.query("DELETE FROM stock_movements");
  await pool.query("DELETE FROM shop_invoice_seq");
  await pool.query("DELETE FROM products");
  await pool.query("DELETE FROM users");
  await pool.query("DELETE FROM shops");
  console.log("Seeded two isolated demo shops:");
  await build("Campus Tech Store", "admin", "staff", "tech");
  await build("Corner Cafe", "cafe", "cafestaff", "cafe");
  console.log("Database: Postgres (DATABASE_URL)");
} catch (e) {
  console.error(`\n[seed failed] ${e.message}\n`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
