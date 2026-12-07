import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import { app, pool, reset, makeUsers, mk } from "./helpers.js";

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
  it("GET /api/auth/me includes username matching login/signup for Dashboard greeting", async () => {
    const me = await admin.get("/api/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.username).toBe("boss");
    expect(me.body.name).toBe("boss");
  });
  it("recovers from transient ECONNRESET on login and still returns 401/200", async () => {
    const origQuery = pool.query.bind(pool);
    const spy = vi.spyOn(pool, "query")
      .mockRejectedValueOnce(Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }))
      .mockImplementation((...args) => origQuery(...args));
    try {
      const bad = await request(app).post("/api/auth/login").send({ username: "boss", password: "wrongwrong" });
      expect(bad.status).toBe(401);
      expect(bad.body.error).toBe("Invalid credentials");

      spy.mockRejectedValueOnce(Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" }));
      const good = await request(app).post("/api/auth/login").send({ username: "boss", password: "password123" });
      expect(good.status).toBe(200);
      expect(good.body.token).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });
  it("recovers from transient connection timeout on signup transaction", async () => {
    const origConnect = pool.connect.bind(pool);
    const timeoutErr = Object.assign(
      new Error("Connection terminated due to connection timeout"),
      { cause: new Error("Connection terminated unexpectedly") }
    );
    const spy = vi.spyOn(pool, "connect")
      .mockRejectedValueOnce(timeoutErr)
      .mockImplementation((...args) => origConnect(...args));
    try {
      const res = await request(app).post("/api/auth/signup").send({
        username: "retry_owner",
        password: "password123",
        shopName: "Retry Shop",
      });
      expect(res.status).toBe(201);
      expect(res.body.token).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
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

describe("login disambiguation (same username across shops)", () => {
  const login = (body) => request(app).post("/api/auth/login").send(body);

  it("(a) normal single-shop login still works unchanged", async () => {
    const r = await login({ username: "boss", password: "password123" });
    expect(r.status).toBe(200);
    expect(r.body.token).toBeTruthy();
    expect(r.body.user.username).toBe("boss");
  });

  it("(b) two shops share a username — login without shopId returns 300 with both shop names, no token", async () => {
    // Create a second independent shop also with a user named "boss"
    const { signup: signupHelper } = await import("./helpers.js");
    const second = await signupHelper({ username: "boss", password: "otherpass1", shopName: "Second Shop" });
    expect(second.status).toBe(201);

    const r = await login({ username: "boss", password: "password123" });
    expect(r.status).toBe(300);
    expect(r.body.ambiguous).toBe(true);
    expect(r.body.token).toBeUndefined();     // no credentials leaked
    expect(r.body.shops).toHaveLength(2);
    expect(r.body.shops.every((s) => s.id && s.name)).toBe(true);
    // invite_code must never appear in the response
    expect(JSON.stringify(r.body)).not.toMatch(/invite/i);
  });

  it("(c) login WITH the correct shopId succeeds for each shop independently", async () => {
    const { signup: signupHelper } = await import("./helpers.js");
    const secondR = await signupHelper({ username: "boss", password: "otherpass1", shopName: "Second Shop" });
    const secondShopId = secondR.body.user.shopId;

    // Get the first shop's id from the existing admin token
    const meR = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${u.admin}`);
    const firstShopId = meR.body.shopId;

    const shop1Login = await login({ username: "boss", password: "password123", shopId: firstShopId });
    expect(shop1Login.status).toBe(200);
    expect(shop1Login.body.token).toBeTruthy();
    expect(shop1Login.body.user.shopId).toBe(firstShopId);

    const shop2Login = await login({ username: "boss", password: "otherpass1", shopId: secondShopId });
    expect(shop2Login.status).toBe(200);
    expect(shop2Login.body.token).toBeTruthy();
    expect(shop2Login.body.user.shopId).toBe(secondShopId);
  });

  it("(d) correct shopId but wrong password returns standard 401 (no information leakage)", async () => {
    const meR = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${u.admin}`);
    const shopId = meR.body.shopId;
    const r = await login({ username: "boss", password: "wrongpassword", shopId });
    expect(r.status).toBe(401);
    expect(r.body.token).toBeUndefined();
  });

  it("(d) shopId that does not match the username returns standard 401 (no information leakage)", async () => {
    const { signup: signupHelper } = await import("./helpers.js");
    // Create a second shop with a DIFFERENT username, to get a shopId that has no "boss" user
    const otherR = await signupHelper({ username: "carol", password: "password123", shopName: "Carol Shop" });
    const otherShopId = otherR.body.user.shopId;

    // Attempt login as "boss" but scoped to a shop that has no such user
    const r = await login({ username: "boss", password: "password123", shopId: otherShopId });
    expect(r.status).toBe(401);
    expect(r.body.token).toBeUndefined();
    // Error message must be identical to the wrong-password case — no info leak
    const wrongPw = await login({ username: "boss", password: "wrongpassword" });
    expect(r.body.error).toBe(wrongPw.body.error);
  });
});
