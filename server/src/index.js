import express from "express";
import cors from "cors";
import PDFDocument from "pdfkit";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import db from "./db.js";

const app = express();
app.disable("x-powered-by");
app.use(cors({ origin: process.env.CORS_ORIGIN || true }));
app.use(express.json());

const wrap = (fn) => (req, res) => {
  try { fn(req, res); }
  catch (e) {
    const code = e.status || (String(e.message).includes("UNIQUE") ? 409 : 500);
    res.status(code).json({ error: e.message });
  }
};
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });

// ---------- Products ----------
app.get("/api/products", wrap((req, res) => {
  const q = `%${req.query.q || ""}%`;
  res.json(db.prepare(
    "SELECT * FROM products WHERE name LIKE ? OR sku LIKE ? OR category LIKE ? ORDER BY name"
  ).all(q, q, q));
}));

app.post("/api/products", wrap((req, res) => {
  const { sku, name, category = "General", cost_price, price, stock = 0, reorder_level = 5 } = req.body;
  if (!sku || !name || cost_price == null || price == null) throw bad("sku, name, cost_price, price required");
  const tx = db.transaction(() => {
    const r = db.prepare(
      "INSERT INTO products(sku,name,category,cost_price,price,stock,reorder_level) VALUES(?,?,?,?,?,?,?)"
    ).run(sku.trim(), name.trim(), category, +cost_price, +price, +stock, +reorder_level);
    if (+stock > 0)
      db.prepare("INSERT INTO stock_movements(product_id,delta,reason) VALUES(?,?,?)").run(r.lastInsertRowid, +stock, "opening");
    return r.lastInsertRowid;
  });
  const id = tx();
  res.status(201).json(db.prepare("SELECT * FROM products WHERE id=?").get(id));
}));

app.put("/api/products/:id", wrap((req, res) => {
  const { name, category, cost_price, price, reorder_level } = req.body;
  const r = db.prepare(
    "UPDATE products SET name=?,category=?,cost_price=?,price=?,reorder_level=? WHERE id=?"
  ).run(name, category, +cost_price, +price, +reorder_level, req.params.id);
  if (!r.changes) throw bad("not found", 404);
  res.json(db.prepare("SELECT * FROM products WHERE id=?").get(req.params.id));
}));

app.delete("/api/products/:id", wrap((req, res) => {
  const used = db.prepare("SELECT 1 FROM sale_items WHERE product_id=? LIMIT 1").get(req.params.id);
  if (used) throw bad("Product has sales history; cannot delete", 409);
  db.prepare("DELETE FROM stock_movements WHERE product_id=?").run(req.params.id);
  db.prepare("DELETE FROM products WHERE id=?").run(req.params.id);
  res.json({ ok: true });
}));

app.post("/api/products/:id/stock", wrap((req, res) => {
  const delta = parseInt(req.body.delta, 10);
  if (!delta) throw bad("delta must be a non-zero integer");
  const tx = db.transaction(() => {
    const p = db.prepare("SELECT stock FROM products WHERE id=?").get(req.params.id);
    if (!p) throw bad("not found", 404);
    if (p.stock + delta < 0) throw bad("Stock cannot go negative");
    db.prepare("UPDATE products SET stock=stock+? WHERE id=?").run(delta, req.params.id);
    db.prepare("INSERT INTO stock_movements(product_id,delta,reason) VALUES(?,?,?)")
      .run(req.params.id, delta, req.body.reason || (delta > 0 ? "restock" : "adjustment"));
  });
  tx();
  res.json(db.prepare("SELECT * FROM products WHERE id=?").get(req.params.id));
}));

app.get("/api/low-stock", wrap((_req, res) => {
  res.json(db.prepare("SELECT * FROM products WHERE stock <= reorder_level ORDER BY stock ASC").all());
}));

// ---------- Sales ----------
const createSale = db.transaction((customer, items) => {
  if (!Array.isArray(items) || !items.length) throw bad("Cart is empty");
  const merged = new Map();
  for (const i of items) {
    const qty = parseInt(i.qty, 10);
    if (!(qty > 0)) throw bad("Invalid quantity");
    merged.set(i.product_id, (merged.get(i.product_id) || 0) + qty);
  }
  const getP = db.prepare("SELECT * FROM products WHERE id=?");
  let total = 0, profit = 0;
  const lines = [];
  for (const [pid, qty] of merged) {
    const p = getP.get(pid);
    if (!p) throw bad(`Product ${pid} not found`, 404);
    if (p.stock < qty) throw bad(`Insufficient stock for ${p.name} (have ${p.stock}, need ${qty})`, 409);
    total += p.price * qty;
    profit += (p.price - p.cost_price) * qty;
    lines.push({ p, qty });
  }
  const count = db.prepare("SELECT COUNT(*) c FROM sales").get().c + 1;
  const invoice_no = `INV-${new Date().getFullYear()}-${String(count).padStart(5, "0")}`;
  const sale = db.prepare("INSERT INTO sales(invoice_no,customer,total,profit) VALUES(?,?,?,?)")
    .run(invoice_no, customer || "Walk-in", +total.toFixed(2), +profit.toFixed(2));
  const insItem = db.prepare("INSERT INTO sale_items(sale_id,product_id,qty,unit_price,unit_cost) VALUES(?,?,?,?,?)");
  const dec = db.prepare("UPDATE products SET stock=stock-? WHERE id=?");
  const mov = db.prepare("INSERT INTO stock_movements(product_id,delta,reason,ref) VALUES(?,?,?,?)");
  for (const { p, qty } of lines) {
    insItem.run(sale.lastInsertRowid, p.id, qty, p.price, p.cost_price);
    dec.run(qty, p.id);
    mov.run(p.id, -qty, "sale", invoice_no);
  }
  return sale.lastInsertRowid;
});

const saleDetail = (id) => {
  const sale = db.prepare("SELECT * FROM sales WHERE id=?").get(id);
  if (!sale) return null;
  sale.items = db.prepare(
    "SELECT si.*, p.name, p.sku FROM sale_items si JOIN products p ON p.id=si.product_id WHERE sale_id=?"
  ).all(id);
  return sale;
};

app.post("/api/sales", wrap((req, res) => {
  const id = createSale(req.body.customer, req.body.items);
  res.status(201).json(saleDetail(id));
}));

app.get("/api/sales", wrap((_req, res) => {
  res.json(db.prepare("SELECT * FROM sales ORDER BY id DESC LIMIT 200").all());
}));

app.get("/api/sales/:id", wrap((req, res) => {
  const s = saleDetail(req.params.id);
  if (!s) throw bad("not found", 404);
  res.json(s);
}));

app.get("/api/sales/:id/invoice", wrap((req, res) => {
  const s = saleDetail(req.params.id);
  if (!s) throw bad("not found", 404);
  const doc = new PDFDocument({ margin: 50 });
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `inline; filename=${s.invoice_no}.pdf`);
  doc.pipe(res);
  doc.fontSize(22).text("INVOICE", { align: "right" });
  doc.fontSize(10).fillColor("#555")
    .text(s.invoice_no, { align: "right" })
    .text(new Date(s.created_at + "Z").toLocaleString("en-IN"), { align: "right" });
  doc.moveDown().fillColor("#000").fontSize(12).text(`Billed to: ${s.customer}`);
  doc.moveDown();
  const y0 = doc.y;
  doc.fontSize(10).text("Item", 50, y0).text("Qty", 320, y0, { width: 40, align: "right" })
    .text("Price", 370, y0, { width: 70, align: "right" }).text("Amount", 450, y0, { width: 90, align: "right" });
  doc.moveTo(50, y0 + 15).lineTo(540, y0 + 15).stroke();
  let y = y0 + 22;
  for (const i of s.items) {
    doc.text(`${i.name} (${i.sku})`, 50, y, { width: 260 })
      .text(String(i.qty), 320, y, { width: 40, align: "right" })
      .text(i.unit_price.toFixed(2), 370, y, { width: 70, align: "right" })
      .text((i.qty * i.unit_price).toFixed(2), 450, y, { width: 90, align: "right" });
    y += 20;
  }
  doc.moveTo(50, y).lineTo(540, y).stroke();
  doc.fontSize(13).text(`Total: Rs. ${s.total.toFixed(2)}`, 50, y + 10, { width: 490, align: "right" });
  doc.fontSize(9).fillColor("#777").text("Thank you for your business.", 50, y + 50, { align: "center" });
  doc.end();
}));

// ---------- Dashboard ----------
app.get("/api/dashboard", wrap((_req, res) => {
  const one = (q, ...a) => db.prepare(q).get(...a);
  const all = (q, ...a) => db.prepare(q).all(...a);
  res.json({
    kpis: {
      revenue: one("SELECT COALESCE(SUM(total),0) v FROM sales").v,
      profit: one("SELECT COALESCE(SUM(profit),0) v FROM sales").v,
      orders: one("SELECT COUNT(*) v FROM sales").v,
      stockValue: one("SELECT COALESCE(SUM(stock*cost_price),0) v FROM products").v,
      lowStock: one("SELECT COUNT(*) v FROM products WHERE stock<=reorder_level").v,
      products: one("SELECT COUNT(*) v FROM products").v,
    },
    trend: all(`SELECT date(created_at) d, SUM(total) revenue, SUM(profit) profit
                FROM sales WHERE created_at >= date('now','-13 days')
                GROUP BY d ORDER BY d`),
    topProducts: all(`SELECT p.name, SUM(si.qty) qty, SUM(si.qty*si.unit_price) revenue
                FROM sale_items si JOIN products p ON p.id=si.product_id
                GROUP BY p.id ORDER BY revenue DESC LIMIT 5`),
    byCategory: all(`SELECT p.category name, SUM(si.qty*si.unit_price) value
                FROM sale_items si JOIN products p ON p.id=si.product_id GROUP BY p.category`),
  });
}));

app.get("/healthz", (_q, r) => { db.prepare("SELECT 1").get(); r.json({ ok: true }); });

// Serve built React app (production image)
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: "1h", index: false }));
  app.get(/^(?!\/api|\/healthz).*/, (_q, r) => r.sendFile(path.join(dist, "index.html")));
}

export { app, db };

if (process.env.NODE_ENV !== "test") {
  const PORT = process.env.PORT || 4000;
  const server = app.listen(PORT, () => console.log(`Listening on :${PORT}`));
  const stop = () => server.close(() => { db.close(); process.exit(0); });
  process.on("SIGTERM", stop); process.on("SIGINT", stop);
}
