import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { app, db } from "../src/index.js";

const mk = (o = {}) =>
  request(app).post("/api/products").send({
    sku: "S" + Math.random().toString(36).slice(2, 8), name: "Widget",
    cost_price: 60, price: 100, stock: 10, reorder_level: 3, ...o,
  }).then((r) => r.body);

const stockOf = (id) => db.prepare("SELECT stock FROM products WHERE id=?").get(id).stock;
const count = (t) => db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;

beforeEach(() => {
  db.exec("DELETE FROM sale_items; DELETE FROM sales; DELETE FROM stock_movements; DELETE FROM products;");
});

describe("products", () => {
  it("creates a product and logs opening stock", async () => {
    const p = await mk({ stock: 7 });
    expect(p.id).toBeTruthy();
    expect(db.prepare("SELECT delta,reason FROM stock_movements WHERE product_id=?").get(p.id))
      .toEqual({ delta: 7, reason: "opening" });
  });

  it("rejects duplicate SKU with 409", async () => {
    await mk({ sku: "DUP" });
    const r = await request(app).post("/api/products")
      .send({ sku: "DUP", name: "x", cost_price: 1, price: 2 });
    expect(r.status).toBe(409);
  });

  it("rejects missing required fields", async () => {
    const r = await request(app).post("/api/products").send({ name: "x" });
    expect(r.status).toBe(400);
  });

  it("refuses to delete a product with sales history", async () => {
    const p = await mk();
    await request(app).post("/api/sales").send({ items: [{ product_id: p.id, qty: 1 }] });
    const r = await request(app).delete(`/api/products/${p.id}`);
    expect(r.status).toBe(409);
  });
});

describe("stock adjustment", () => {
  it("adds and removes stock with an audit row", async () => {
    const p = await mk({ stock: 5 });
    await request(app).post(`/api/products/${p.id}/stock`).send({ delta: 5 });
    await request(app).post(`/api/products/${p.id}/stock`).send({ delta: -3 });
    expect(stockOf(p.id)).toBe(7);
    expect(count("stock_movements")).toBe(3);
  });

  it("blocks adjustments that would go negative", async () => {
    const p = await mk({ stock: 2 });
    const r = await request(app).post(`/api/products/${p.id}/stock`).send({ delta: -3 });
    expect(r.status).toBe(400);
    expect(stockOf(p.id)).toBe(2);
  });

  it("rejects zero / non-numeric delta", async () => {
    const p = await mk();
    for (const delta of [0, "abc"])
      expect((await request(app).post(`/api/products/${p.id}/stock`).send({ delta })).status).toBe(400);
  });
});

describe("checkout", () => {
  it("deducts stock, computes total/profit, logs movement", async () => {
    const a = await mk({ price: 100, cost_price: 60, stock: 10 });
    const b = await mk({ price: 50, cost_price: 20, stock: 10 });
    const r = await request(app).post("/api/sales").send({
      customer: "Test", items: [{ product_id: a.id, qty: 2 }, { product_id: b.id, qty: 3 }],
    });
    expect(r.status).toBe(201);
    expect(r.body.total).toBe(350);           // 200 + 150
    expect(r.body.profit).toBe(80 + 90);      // (40*2) + (30*3)
    expect(r.body.invoice_no).toMatch(/^INV-\d{4}-\d{5}$/);
    expect(stockOf(a.id)).toBe(8);
    expect(stockOf(b.id)).toBe(7);
    expect(db.prepare("SELECT COUNT(*) c FROM stock_movements WHERE reason='sale'").get().c).toBe(2);
  });

  it("rolls back EVERYTHING when one line is short on stock", async () => {
    const ok = await mk({ stock: 10 });
    const short = await mk({ stock: 1 });
    const r = await request(app).post("/api/sales").send({
      items: [{ product_id: ok.id, qty: 5 }, { product_id: short.id, qty: 2 }],
    });
    expect(r.status).toBe(409);
    expect(stockOf(ok.id)).toBe(10);          // first line NOT deducted
    expect(stockOf(short.id)).toBe(1);
    expect(count("sales")).toBe(0);
    expect(count("sale_items")).toBe(0);
  });

  it("merges duplicate product lines before checking stock", async () => {
    const p = await mk({ stock: 5 });
    const r = await request(app).post("/api/sales").send({
      items: [{ product_id: p.id, qty: 3 }, { product_id: p.id, qty: 3 }],
    });
    expect(r.status).toBe(409);               // 3+3 > 5, must not slip through as two valid lines
    expect(stockOf(p.id)).toBe(5);
  });

  it("rejects empty cart, bad qty, unknown product", async () => {
    const p = await mk();
    expect((await request(app).post("/api/sales").send({ items: [] })).status).toBe(400);
    for (const qty of [0, -1, "x"])
      expect((await request(app).post("/api/sales").send({ items: [{ product_id: p.id, qty }] })).status).toBe(400);
    expect((await request(app).post("/api/sales").send({ items: [{ product_id: 9999, qty: 1 }] })).status).toBe(404);
  });

  it("keeps historical profit after a price change", async () => {
    const p = await mk({ price: 100, cost_price: 60 });
    const s = (await request(app).post("/api/sales").send({ items: [{ product_id: p.id, qty: 1 }] })).body;
    await request(app).put(`/api/products/${p.id}`).send({ name: "W", category: "G", cost_price: 90, price: 500, reorder_level: 1 });
    const again = (await request(app).get(`/api/sales/${s.id}`)).body;
    expect(again.items[0].unit_price).toBe(100);
    expect(again.total).toBe(100);
  });

  it("never lets concurrent-style sequential sales oversell", async () => {
    const p = await mk({ stock: 3 });
    const results = [];
    for (let i = 0; i < 5; i++)
      results.push((await request(app).post("/api/sales").send({ items: [{ product_id: p.id, qty: 1 }] })).status);
    expect(results.filter((s) => s === 201)).toHaveLength(3);
    expect(results.filter((s) => s === 409)).toHaveLength(2);
    expect(stockOf(p.id)).toBe(0);
  });
});

describe("low stock, invoice, dashboard", () => {
  it("lists only products at/below reorder level", async () => {
    await mk({ name: "Plenty", stock: 50, reorder_level: 5 });
    const low = await mk({ name: "Scarce", stock: 3, reorder_level: 5 });
    const r = await request(app).get("/api/low-stock");
    expect(r.body.map((x) => x.id)).toEqual([low.id]);
  });

  it("returns a real PDF for an invoice", async () => {
    const p = await mk();
    const s = (await request(app).post("/api/sales").send({ items: [{ product_id: p.id, qty: 1 }] })).body;
    const r = await request(app).get(`/api/sales/${s.id}/invoice`).buffer().parse((res, cb) => {
      const c = []; res.on("data", (d) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c)));
    });
    expect(r.headers["content-type"]).toBe("application/pdf");
    expect(r.body.subarray(0, 4).toString()).toBe("%PDF");
  });

  it("dashboard KPIs match the data", async () => {
    const p = await mk({ price: 100, cost_price: 60, stock: 10 });
    await request(app).post("/api/sales").send({ items: [{ product_id: p.id, qty: 2 }] });
    const k = (await request(app).get("/api/dashboard")).body.kpis;
    expect(k.revenue).toBe(200);
    expect(k.profit).toBe(80);
    expect(k.orders).toBe(1);
    expect(k.stockValue).toBe(8 * 60);
  });

  it("healthz responds", async () => {
    expect((await request(app).get("/healthz")).body).toEqual({ ok: true });
  });
});
