import { describe, it, expect, beforeEach } from "vitest";
import { pool, reset, makeUsers, mk, stockOf } from "./helpers.js";

let api;
beforeEach(async () => { await reset(); const u = await makeUsers(); api = u.as(u.admin); });

describe("products", () => {
  it("creates a product and logs opening stock", async () => {
    const p = await mk(api, { stock: 7 });
    expect(p.id).toBeTruthy();
    expect((await pool.query("SELECT delta,reason FROM stock_movements WHERE product_id=$1", [p.id])).rows[0]).toEqual({ delta: 7, reason: "opening" });
  });
  it("duplicate SKU -> 409", async () => {
    await mk(api, { sku: "DUP" });
    expect((await api.post("/api/products", { sku: "DUP", name: "x", cost_paise: 1, price_paise: 2 })).status).toBe(409);
  });
  it("validation returns structured details", async () => {
    const r = await api.post("/api/products", { name: "x", cost_paise: -5, price_paise: "abc" });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("Validation failed");
    expect(r.body.details.map((d) => d.path)).toEqual(expect.arrayContaining(["sku", "cost_paise", "price_paise"]));
  });
  it("rejects fractional paise (money must be integers)", async () => {
    expect((await api.post("/api/products", { sku: "F", name: "x", cost_paise: 10.5, price_paise: 20 })).status).toBe(400);
  });
  it("cannot delete a product with sales history", async () => {
    const p = await mk(api);
    await api.post("/api/sales", { items: [{ product_id: p.id, qty: 1 }] });
    expect((await api.del(`/api/products/${p.id}`)).status).toBe(409);
  });
  it("404 for unknown product", async () => {
    expect((await api.put("/api/products/9999", { name: "x", category: "c", cost_paise: 1, price_paise: 2, reorder_level: 1 })).status).toBe(404);
  });
  it("search matches name, sku and category", async () => {
    await mk(api, { sku: "ZZ-1", name: "Gizmo", category: "Tools" });
    await mk(api, { sku: "YY-2", name: "Other", category: "Misc" });
    expect((await api.get("/api/products?q=gizmo")).body).toHaveLength(1);
    expect((await api.get("/api/products?q=YY")).body).toHaveLength(1);
    expect((await api.get("/api/products?q=Tools")).body).toHaveLength(1);
  });
});

describe("stock adjustment", () => {
  it("adds and removes with audit rows", async () => {
    const p = await mk(api, { stock: 5 });
    await api.post(`/api/products/${p.id}/stock`, { delta: 5 });
    await api.post(`/api/products/${p.id}/stock`, { delta: -3 });
    expect(await stockOf(p.id)).toBe(7);
    expect((await api.get(`/api/products/${p.id}/movements`)).body).toHaveLength(3);
  });
  it("never goes negative", async () => {
    const p = await mk(api, { stock: 2 });
    const r = await api.post(`/api/products/${p.id}/stock`, { delta: -3 });
    expect(r.status).toBe(400);
    expect(await stockOf(p.id)).toBe(2);
  });
  it("rejects zero and non-numeric delta", async () => {
    const p = await mk(api);
    for (const delta of [0, "abc"]) expect((await api.post(`/api/products/${p.id}/stock`, { delta })).status).toBe(400);
  });
  it("404 when product missing", async () => {
    expect((await api.post("/api/products/9999/stock", { delta: 1 })).status).toBe(404);
  });
  it("stock always equals SUM(movements) (ledger invariant)", async () => {
    const p = await mk(api, { stock: 10 });
    await api.post(`/api/products/${p.id}/stock`, { delta: 4 });
    await api.post("/api/sales", { items: [{ product_id: p.id, qty: 3 }] });
    await api.post(`/api/products/${p.id}/stock`, { delta: -2 });
    const sum = Number((await pool.query("SELECT SUM(delta) s FROM stock_movements WHERE product_id=$1", [p.id])).rows[0].s);
    expect(await stockOf(p.id)).toBe(sum);
  });
});

describe("low stock", () => {
  it("lists only products at/below reorder level", async () => {
    await mk(api, { name: "Plenty", stock: 50, reorder_level: 5 });
    const low = await mk(api, { name: "Scarce", stock: 3, reorder_level: 5 });
    expect((await api.get("/api/low-stock")).body.map((x) => x.id)).toEqual([low.id]);
  });
});
