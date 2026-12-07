import { describe, it, expect, beforeEach } from "vitest";
import { pool, reset, makeUsers, mk, stockOf, count } from "./helpers.js";

let api;
beforeEach(async () => { await reset(); const u = await makeUsers(); api = u.as(u.staff); admin_ = u.as(u.admin); });
let admin_;

const sell = (items, extra = {}) => api.post("/api/sales", { items, ...extra });

describe("checkout", () => {
  it("deducts stock, computes total/profit in paise, logs movements", async () => {
    const a = await mk(admin_, { price_paise: 10000, cost_paise: 6000, stock: 10 });
    const b = await mk(admin_, { price_paise: 5000, cost_paise: 2000, stock: 10 });
    const r = await sell([{ product_id: a.id, qty: 2 }, { product_id: b.id, qty: 3 }], { customer: "Test" });
    expect(r.status).toBe(201);
    expect(r.body.total_paise).toBe(35000);
    expect(r.body.profit_paise).toBe(8000 + 9000);
    expect(r.body.invoice_no).toMatch(/^INV-\d{4}-\d{5}$/);
    expect(await stockOf(a.id)).toBe(8);
    expect(await stockOf(b.id)).toBe(7);
    expect(Number((await pool.query("SELECT COUNT(*) c FROM stock_movements WHERE reason='sale'")).rows[0].c)).toBe(2);
  });

  it("rolls back EVERYTHING when one line is short", async () => {
    const ok = await mk(admin_, { stock: 10 });
    const short = await mk(admin_, { stock: 1 });
    const r = await sell([{ product_id: ok.id, qty: 5 }, { product_id: short.id, qty: 2 }]);
    expect(r.status).toBe(409);
    expect(r.body.details).toMatchObject({ product_id: short.id, available: 1, requested: 2 });
    expect(await stockOf(ok.id)).toBe(10);
    expect(await stockOf(short.id)).toBe(1);
    expect(await count("sales")).toBe(0);
    expect(await count("sale_items")).toBe(0);
  });

  it("merges duplicate lines before the stock check", async () => {
    const p = await mk(admin_, { stock: 5 });
    const r = await sell([{ product_id: p.id, qty: 3 }, { product_id: p.id, qty: 3 }]);
    expect(r.status).toBe(409);
    expect(await stockOf(p.id)).toBe(5);
  });

  it("validates cart: empty, bad qty, unknown product", async () => {
    const p = await mk(admin_);
    expect((await sell([])).status).toBe(400);
    for (const qty of [0, -1, "x", 1.5]) expect((await sell([{ product_id: p.id, qty }])).status).toBe(400);
    expect((await sell([{ product_id: 9999, qty: 1 }])).status).toBe(404);
  });

  it("unknown product mid-cart rolls back earlier lines", async () => {
    const p = await mk(admin_, { stock: 5 });
    const r = await sell([{ product_id: p.id, qty: 2 }, { product_id: 9999, qty: 1 }]);
    expect(r.status).toBe(404);
    expect(await stockOf(p.id)).toBe(5);
    expect(await count("sales")).toBe(0);
  });

  it("price snapshot survives later price edits", async () => {
    const p = await mk(admin_, { price_paise: 10000, cost_paise: 6000 });
    const s = (await sell([{ product_id: p.id, qty: 1 }])).body;
    await admin_.put(`/api/products/${p.id}`, { name: "W", category: "G", cost_paise: 9000, price_paise: 50000, reorder_level: 1 });
    const again = (await api.get(`/api/sales/${s.id}`)).body;
    expect(again.items[0].unit_price_paise).toBe(10000);
    expect(again.total_paise).toBe(10000);
  });

  it("never oversells across repeated sales", async () => {
    const p = await mk(admin_, { stock: 3 });
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await sell([{ product_id: p.id, qty: 1 }])).status);
    expect(codes.filter((c) => c === 201)).toHaveLength(3);
    expect(codes.filter((c) => c === 409)).toHaveLength(2);
    expect(await stockOf(p.id)).toBe(0);
  });

  it("DB CHECK is the backstop: a raw negative update is rejected", async () => {
    const p = await mk(admin_, { stock: 1 });
    // Postgres reports this as a check_violation (code 23514), with lower-case message text --
    // different from SQLite's "CHECK constraint failed", and a rejected promise, not a sync throw.
    await expect(pool.query("UPDATE products SET stock = stock - 5 WHERE id=$1", [p.id]))
      .rejects.toMatchObject({ code: "23514" });
  });
});

describe("concurrent checkouts", () => {
  it("two simultaneous checkouts in the same shop get distinct invoice numbers", async () => {
    const p = await mk(admin_, { stock: 100 });
    // Fire both checkouts at the same time (no await between them).
    const [r1, r2] = await Promise.all([
      sell([{ product_id: p.id, qty: 1 }]),
      sell([{ product_id: p.id, qty: 1 }]),
    ]);
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(r1.body.invoice_no).not.toBe(r2.body.invoice_no);
    expect(await stockOf(p.id)).toBe(98);
  });

  it("allocates next invoice number without 409 when shop has pre-existing/seeded sales without shop_invoice_seq", async () => {
    const p = await mk(admin_, { stock: 50 });
    const me = (await admin_.get("/api/auth/me")).body;
    const year = new Date().getFullYear();

    // Simulate seeded sales inserted directly into sales without populating shop_invoice_seq.
    for (let n = 1; n <= 3; n++) {
      await pool.query(
        `INSERT INTO sales(shop_id, invoice_no, customer, total_paise, profit_paise, created_by)
         VALUES($1, $2, 'Seeded', 10000, 4000, $3)`,
        [me.shopId, `INV-${year}-${String(n).padStart(5, "0")}`, me.id]
      );
    }
    expect(await count("shop_invoice_seq")).toBe(0);

    const r1 = await sell([{ product_id: p.id, qty: 1 }]);
    expect(r1.status).toBe(201);
    expect(r1.body.invoice_no).toBe(`INV-${year}-00004`);

    const [r2, r3] = await Promise.all([
      sell([{ product_id: p.id, qty: 1 }]),
      sell([{ product_id: p.id, qty: 1 }]),
    ]);
    expect(r2.status).toBe(201);
    expect(r3.status).toBe(201);
    expect([r2.body.invoice_no, r3.body.invoice_no].sort()).toEqual([
      `INV-${year}-00005`,
      `INV-${year}-00006`,
    ]);
  });
});

describe("idempotency", () => {
  it("same key twice -> one sale, one deduction, same invoice", async () => {
    const p = await mk(admin_, { stock: 10 });
    const key = "client-key-12345";
    const a = await sell([{ product_id: p.id, qty: 2 }], { idempotencyKey: key });
    const b = await sell([{ product_id: p.id, qty: 2 }], { idempotencyKey: key });
    expect(a.status).toBe(201);
    expect(b.status).toBe(200);
    expect(b.body.invoice_no).toBe(a.body.invoice_no);
    expect(await stockOf(p.id)).toBe(8);
    expect(await count("sales")).toBe(1);
  });
});

describe("sales list (keyset pagination)", () => {
  it("pages newest-first with a stable cursor and no overlap", async () => {
    const p = await mk(admin_, { stock: 100 });
    for (let i = 0; i < 7; i++) await sell([{ product_id: p.id, qty: 1 }]);
    const p1 = (await api.get("/api/sales?limit=3")).body;
    expect(p1.data).toHaveLength(3);
    expect(p1.nextCursor).toBeTruthy();
    const p2 = (await api.get(`/api/sales?limit=3&before=${p1.nextCursor}`)).body;
    const p3 = (await api.get(`/api/sales?limit=3&before=${p2.nextCursor}`)).body;
    const ids = [...p1.data, ...p2.data, ...p3.data].map((s) => s.id);
    expect(new Set(ids).size).toBe(7);
    expect(ids).toEqual([...ids].sort((a, b) => b - a));
    expect(p3.nextCursor).toBeNull();
  });
  it("rejects absurd limits", async () => {
    expect((await api.get("/api/sales?limit=100000")).status).toBe(400);
  });
});

describe("invoice, dashboard", () => {
  it("returns a real PDF", async () => {
    const p = await mk(admin_);
    const s = (await sell([{ product_id: p.id, qty: 1 }])).body;
    const r = await api.get(`/api/sales/${s.id}/invoice`).buffer().parse((res, cb) => {
      const c = []; res.on("data", (d) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c)));
    });
    expect(r.headers["content-type"]).toBe("application/pdf");
    expect(r.body.subarray(0, 4).toString()).toBe("%PDF");
  });
  it("dashboard KPIs match data (paise)", async () => {
    const p = await mk(admin_, { price_paise: 10000, cost_paise: 6000, stock: 10 });
    await sell([{ product_id: p.id, qty: 2 }]);
    const k = (await api.get("/api/dashboard")).body.kpis;
    expect(k).toMatchObject({ revenue_paise: 20000, profit_paise: 8000, orders: 1, stock_value_paise: 8 * 6000 });
  });
  it("dashboard days param is validated", async () => {
    expect((await api.get("/api/dashboard?days=0")).status).toBe(400);
    expect((await api.get("/api/dashboard?days=7")).status).toBe(200);
  });
});

describe("query-string routes (regression: req.query is getter-only)", () => {
  it("applies defaults and coercion to query params", async () => {
    const p = await mk(admin_, { stock: 100 });
    for (let i = 0; i < 3; i++) await sell([{ product_id: p.id, qty: 1 }]);
    const r = await api.get("/api/sales?limit=2");
    expect(r.status).toBe(200);
    expect(r.body.data).toHaveLength(2);
    expect((await api.get("/api/sales")).status).toBe(200);          // default limit
    expect((await api.get("/api/dashboard")).status).toBe(200);      // default days
    expect((await api.get("/api/products?q=")).status).toBe(200);
  });
});
