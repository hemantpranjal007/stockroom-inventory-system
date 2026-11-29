import db from "./db.js";
db.exec("DELETE FROM sale_items; DELETE FROM sales; DELETE FROM stock_movements; DELETE FROM products;");
const P = [
  ["KB-001","Mechanical Keyboard","Peripherals",1800,2999,25,8],
  ["MS-002","Wireless Mouse","Peripherals",350,699,60,15],
  ["MN-003","24\" IPS Monitor","Displays",7200,9499,12,5],
  ["HD-004","1TB NVMe SSD","Storage",3600,4799,18,6],
  ["HD-005","2TB External HDD","Storage",4100,5299,4,6],
  ["CB-006","USB-C Cable 1m","Accessories",60,199,150,40],
  ["HS-007","Gaming Headset","Audio",1100,1899,9,10],
  ["WC-008","1080p Webcam","Peripherals",900,1599,3,5],
  ["LP-009","Laptop Stand","Accessories",450,899,30,10],
  ["SP-010","Bluetooth Speaker","Audio",1300,2199,14,6],
];
const ins = db.prepare("INSERT INTO products(sku,name,category,cost_price,price,stock,reorder_level) VALUES(?,?,?,?,?,?,?)");
const mov = db.prepare("INSERT INTO stock_movements(product_id,delta,reason) VALUES(?,?,'opening')");
db.transaction(() => { for (const p of P) { const r = ins.run(...p); mov.run(r.lastInsertRowid, p[5]); } })();

// 14 days of synthetic sales (direct insert so history is backdated)
const prods = db.prepare("SELECT * FROM products").all();
const insSale = db.prepare("INSERT INTO sales(invoice_no,customer,total,profit,created_at) VALUES(?,?,?,?,?)");
const insItem = db.prepare("INSERT INTO sale_items(sale_id,product_id,qty,unit_price,unit_cost) VALUES(?,?,?,?,?)");
const dec = db.prepare("UPDATE products SET stock=MAX(stock-?,0) WHERE id=?");
let n = 0;
db.transaction(() => {
  for (let d = 13; d >= 0; d--) {
    for (let k = 0; k < 2 + Math.floor(Math.random() * 3); k++) {
      const picks = [...prods].sort(() => Math.random() - 0.5).slice(0, 1 + Math.floor(Math.random() * 3));
      let total = 0, profit = 0;
      const lines = picks.map(p => { const q = 1 + Math.floor(Math.random() * 3); total += q * p.price; profit += q * (p.price - p.cost_price); return [p, q]; });
      const ts = new Date(Date.now() - d * 864e5).toISOString().replace("T", " ").slice(0, 19);
      const s = insSale.run(`INV-SEED-${String(++n).padStart(5, "0")}`, ["Walk-in","Acme Corp","R. Sharma","Priya N."][n % 4], total, profit, ts);
      for (const [p, q] of lines) { insItem.run(s.lastInsertRowid, p.id, q, p.price, p.cost_price); dec.run(q, p.id); }
    }
  }
})();
console.log("Seeded", P.length, "products and", n, "sales");
