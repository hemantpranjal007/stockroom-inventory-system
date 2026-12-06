import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { app, reset, makeUsers, mk } from "./helpers.js";

let u, admin, staff;
beforeEach(async () => { await reset(); u = await makeUsers(); admin = u.as(u.admin); staff = u.as(u.staff); });

describe("authentication", () => {
  it("rejects requests with no token", async () => {
    expect((await request(app).get("/api/products")).status).toBe(401);
  });
  it("rejects a garbage token", async () => {
    expect((await request(app).get("/api/products").set("Authorization", "Bearer nope")).status).toBe(401);
  });
  it("login fails with wrong password and unknown user alike", async () => {
    const a = await request(app).post("/api/auth/login").send({ username: "boss", password: "wrongwrong" });
    const b = await request(app).post("/api/auth/login").send({ username: "ghost", password: "wrongwrong" });
    expect(a.status).toBe(401); expect(b.status).toBe(401);
    expect(a.body.error).toBe(b.body.error); // no user enumeration
  });
  it("login returns token + role, never the hash", async () => {
    const r = await request(app).post("/api/auth/login").send({ username: "boss", password: "password123" });
    expect(r.body.user.role).toBe("admin");
    expect(JSON.stringify(r.body)).not.toMatch(/hash/i);
  });
  it("healthz is public", async () => {
    expect((await request(app).get("/healthz")).status).toBe(200);
  });
});

describe("authorization (RBAC)", () => {
  it("staff can read products but cannot create, edit, delete or adjust stock", async () => {
    const p = await mk(admin);
    expect((await staff.get("/api/products")).status).toBe(200);
    expect((await staff.post("/api/products", { sku: "X", name: "x", cost_paise: 1, price_paise: 2 })).status).toBe(403);
    expect((await staff.put(`/api/products/${p.id}`, { name: "x", category: "c", cost_paise: 1, price_paise: 2, reorder_level: 1 })).status).toBe(403);
    expect((await staff.del(`/api/products/${p.id}`)).status).toBe(403);
    expect((await staff.post(`/api/products/${p.id}/stock`, { delta: 5 })).status).toBe(403);
  });
  it("staff can sell", async () => {
    const p = await mk(admin);
    expect((await staff.post("/api/sales", { items: [{ product_id: p.id, qty: 1 }] })).status).toBe(201);
  });
  it("only admin manages users", async () => {
    expect((await staff.get("/api/users")).status).toBe(403);
    expect((await staff.post("/api/users", { username: "evil", password: "password123", role: "admin" })).status).toBe(403);
    expect((await admin.post("/api/users", { username: "newbie", password: "password123", role: "staff" })).status).toBe(201);
  });
  it("rejects weak passwords and duplicate usernames", async () => {
    expect((await admin.post("/api/users", { username: "abc", password: "short", role: "staff" })).status).toBe(400);
    expect((await admin.post("/api/users", { username: "boss", password: "password123", role: "staff" })).status).toBe(409);
  });
});
