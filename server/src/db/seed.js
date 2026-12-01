import db from "./index.js";
import { signup, createUser } from "../services/auth.service.js";

db.exec("DELETE FROM sale_items; DELETE FROM sales; DELETE FROM stock_movements; DELETE FROM products; DELETE FROM users; DELETE FROM shops;");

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

const build = (shopName, adminUser, staffUser, catalogKey) => {
  const a = signup({ username: adminUser, password: "admin12345", shopName });
  const shopId = a.shop.id;
  const code = db.prepare("SELECT invite_code FROM shops WHERE id=?").get(shopId).invite_code;
  createUser(shopId, { username: staffUser, password: "staff12345", role: "staff" });

  const ins = db.prepare("INSERT INTO products(shop_id,sku,name,category,cost_paise,price_paise,stock,reorder_level) VALUES(?,?,?,?,?,?,?,?)");
  const mov = db.prepare("INSERT INTO stock_movements(shop_id,product_id,delta,reason,created_by) VALUES(?,?,?,'opening',?)");
  db.transaction(() => {
    for (const [sku,n,c,cost,price,stock,rl] of CATALOGS[catalogKey]) {
      const r = ins.run(shopId, sku, n, c, rs(cost), rs(price), stock, rl);
      mov.run(shopId, r.lastInsertRowid, stock, a.user.id);
    }
  })();

  const prods = db.prepare("SELECT * FROM products WHERE shop_id=?").all(shopId);
  const insSale = db.prepare("INSERT INTO sales(shop_id,invoice_no,customer,total_paise,profit_paise,created_by,created_at) VALUES(?,?,?,?,?,?,?)");
  const insItem = db.prepare("INSERT INTO sale_items(sale_id,product_id,qty,unit_price_paise,unit_cost_paise) VALUES(?,?,?,?,?)");
  const dec = db.prepare("UPDATE products SET stock=MAX(stock-?,0) WHERE id=?");
  let n = 0;
  db.transaction(() => {
    for (let d = 13; d >= 0; d--) {
      for (let k = 0; k < 2 + Math.floor(Math.random() * 3); k++) {
        const picks = [...prods].sort(() => Math.random() - 0.5).slice(0, 1 + Math.floor(Math.random() * 3));
        let total = 0, profit = 0;
        const lines = picks.map((p) => { const q = 1 + Math.floor(Math.random() * 3); total += q * p.price_paise; profit += q * (p.price_paise - p.cost_paise); return [p, q]; });
        const ts = new Date(Date.now() - d * 864e5).toISOString().replace("T", " ").slice(0, 19);
        const s = insSale.run(shopId, `INV-${new Date().getFullYear()}-${String(++n).padStart(5, "0")}`, ["Walk-in","Acme Corp","R. Sharma","Priya N."][n % 4], total, profit, a.user.id, ts);
        for (const [p, q] of lines) { insItem.run(s.lastInsertRowid, p.id, q, p.price_paise, p.cost_paise); dec.run(q, p.id); }
      }
    }
  })();
  console.log(`  ${shopName}: ${CATALOGS[catalogKey].length} products, ${n} sales | ${adminUser}/admin12345  ${staffUser}/staff12345 | invite ${code}`);
};

try {
  console.log("Seeded two isolated demo shops:");
  build("Campus Tech Store", "admin", "staff", "tech");
  build("Corner Cafe", "cafe", "cafestaff", "cafe");
  console.log(`Database: ${process.env.DB_PATH || "inventory.db"}`);
} catch (e) {
  console.error(`\n[seed failed] ${e.message}\n`);
  process.exit(1);
}
