import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { app, pool, reset, makeShop, mk, stockOf, count } from "./helpers.js";

let A, B, aProd, bProd;
beforeEach(async () => {
  await reset();
  A = await makeShop("alice");
  B = await makeShop("bob");
  aProd = await mk(A.admin, { sku: "SKU1", name: "Alice Widget", stock: 10 });
  bProd = await mk(B.admin, { sku: "SKU1", name: "Bob Widget", stock: 10 });   // same SKU, different shop
});

describe("tenant isolation: reads", () => {
  it("each shop lists only its own products", async () => {
    expect((await A.admin.get("/api/products")).body.map((p) => p.name)).toEqual(["Alice Widget"]);
    expect((await B.admin.get("/api/products")).body.map((p) => p.name)).toEqual(["Bob Widget"]);
  });
  it("same SKU in two shops is allowed; duplicate within one shop is not", async () => {
    expect(aProd.id).not.toBe(bProd.id);
    expect((await A.admin.post("/api/products", { sku: "SKU1", name: "x", cost_paise: 1, price_paise: 2 })).status).toBe(409);
  });
  it("low-stock, dashboard and sales lists are scoped", async () => {
    await mk(A.admin, { name: "Scarce", stock: 1, reorder_level: 5 });
    expect((await A.admin.get("/api/low-stock")).body).toHaveLength(1);
    expect((await B.admin.get("/api/low-stock")).body).toHaveLength(0);
    await A.staff.post("/api/sales", { items: [{ product_id: aProd.id, qty: 2 }] });
    expect((await A.admin.get("/api/dashboard")).body.kpis.orders).toBe(1);
    expect((await B.admin.get("/api/dashboard")).body.kpis.orders).toBe(0);
    expect((await B.admin.get("/api/sales")).body.data).toHaveLength(0);
  });
  it("a new shop starts completely empty", async () => {
    const C = await makeShop("carol");
    expect((await C.admin.get("/api/products")).body).toEqual([]);
    expect((await C.admin.get("/api/dashboard")).body.kpis).toMatchObject({ revenue_paise: 0, orders: 0, products: 0 });
  });
});

describe("tenant isolation: cross-tenant access by id is a 404, never a leak", () => {
  it("cannot read, edit, delete or adjust another shop's product", async () => {
    expect((await B.admin.put(`/api/products/${aProd.id}`, { name: "pwn", category: "c", cost_paise: 1, price_paise: 1, reorder_level: 1 })).status).toBe(404);
    expect((await B.admin.del(`/api/products/${aProd.id}`)).status).toBe(404);
    expect((await B.admin.post(`/api/products/${aProd.id}/stock`, { delta: 100 })).status).toBe(404);
    expect((await B.admin.get(`/api/products/${aProd.id}/movements`)).status).toBe(404);
    expect(await stockOf(aProd.id)).toBe(10);
    expect((await pool.query("SELECT name FROM products WHERE id=$1", [aProd.id])).rows[0].name).toBe("Alice Widget");
  });
  it("cannot sell another shop's product, and the failed sale changes nothing", async () => {
    const r = await B.staff.post("/api/sales", { items: [{ product_id: aProd.id, qty: 1 }] });
    expect(r.status).toBe(404);
    expect(await stockOf(aProd.id)).toBe(10);
    expect(await count("sales")).toBe(0);
  });
  it("a mixed cart (own + foreign product) rolls back fully", async () => {
    const r = await B.staff.post("/api/sales", { items: [{ product_id: bProd.id, qty: 3 }, { product_id: aProd.id, qty: 1 }] });
    expect(r.status).toBe(404);
    expect(await stockOf(bProd.id)).toBe(10);
    expect(await count("sales")).toBe(0);
  });
  it("cannot fetch another shop's sale or invoice", async () => {
    const s = (await A.staff.post("/api/sales", { items: [{ product_id: aProd.id, qty: 1 }] })).body;
    expect((await B.admin.get(`/api/sales/${s.id}`)).status).toBe(404);
    expect((await B.admin.get(`/api/sales/${s.id}/invoice`)).status).toBe(404);
    expect((await request(app).get(`/api/sales/${s.id}/invoice?token=${B.admin.token}`)).status).toBe(404);
    expect((await request(app).get(`/api/sales/${s.id}/invoice?token=${A.admin.token}`)).status).toBe(200);
  });
  it("another shop's idempotency key cannot replay or collide", async () => {
    const key = "shared-key-12345";
    const a = await A.staff.post("/api/sales", { items: [{ product_id: aProd.id, qty: 1 }], idempotencyKey: key });
    const b = await B.staff.post("/api/sales", { items: [{ product_id: bProd.id, qty: 1 }], idempotencyKey: key });
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);                       // not a replay of A's sale
    expect(b.body.items[0].product_id).toBe(bProd.id);
    expect(await stockOf(bProd.id)).toBe(9);
  });
  it("invoice numbers restart per shop", async () => {
    const a = (await A.staff.post("/api/sales", { items: [{ product_id: aProd.id, qty: 1 }] })).body;
    const b = (await B.staff.post("/api/sales", { items: [{ product_id: bProd.id, qty: 1 }] })).body;
    expect(a.invoice_no).toBe(b.invoice_no);          // both are #00001 in their own shop
    expect(a.id).not.toBe(b.id);
  });
});

describe("tenant isolation: team management", () => {
  it("admin only lists and creates users inside its own shop", async () => {
    expect((await A.admin.get("/api/users")).body.map((u) => u.username).sort()).toEqual(["alice", "alice_staff"]);
    const r = await A.admin.post("/api/users", { username: "newhire", password: "password123", role: "staff", shopId: B.shopId });
    expect(r.status).toBe(201);
    expect(r.body.shopId).toBe(A.shopId);             // shopId in the body is ignored
    expect((await B.admin.get("/api/users")).body.map((u) => u.username)).not.toContain("newhire");
  });
  it("admin of A cannot become admin of B via invite code", async () => {
    const r = await request(app).post("/api/auth/signup").send({ username: "inviteabuser", password: "password123", inviteCode: B.code });
    expect(r.body.user.role).toBe("staff");           // invites only ever grant staff
  });
  it("a forged shop claim in a token is rejected", async () => {
    const jwt = (await import("jsonwebtoken")).default;
    const forged = jwt.sign({ sub: 1, role: "admin", name: "x", shop: B.shopId }, "wrong-secret");
    expect((await request(app).get("/api/products").set("Authorization", `Bearer ${forged}`)).status).toBe(401);
  });
});
