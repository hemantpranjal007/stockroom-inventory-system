import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { app, pool, reset, signup } from "./helpers.js";

beforeEach(() => reset());

describe("signup: new workspace", () => {
  it("creates a private shop and makes the user its admin", async () => {
    const r = await signup({ username: "founder", password: "password123", shopName: "Founder Mart" });
    expect(r.status).toBe(201);
    expect(r.body.user.role).toBe("admin");
    expect(r.body.shop.name).toBe("Founder Mart");
    expect(Number((await pool.query("SELECT COUNT(*) c FROM shops")).rows[0].c)).toBe(1);
  });
  it("every new signup gets its OWN shop, not the first user's", async () => {
    const a = await signup({ username: "first", password: "password123" });
    const b = await signup({ username: "second", password: "password123" });
    expect(a.body.user.shopId).not.toBe(b.body.user.shopId);
    expect(b.body.user.role).toBe("admin");
  });
  it("defaults the shop name", async () => {
    expect((await signup({ username: "mira", password: "password123" })).body.shop.name).toBe("mira's shop");
  });
  it("token works immediately", async () => {
    const r = await signup({ username: "founder", password: "password123" });
    const me = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${r.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.role).toBe("admin");
  });
  it("rejects short passwords, bad usernames, duplicates within same shop", async () => {
    expect((await signup({ username: "okname", password: "short" })).status).toBe(400);
    expect((await signup({ username: "a", password: "password123" })).status).toBe(400);
    expect((await signup({ username: "bad name!", password: "password123" })).status).toBe(400);
    // Duplicate username within the SAME shop (via invite code) must be rejected.
    const owner = await signup({ username: "dupe", password: "password123" });
    const code = (await request(app).get("/api/auth/me").set("Authorization", `Bearer ${owner.body.token}`)).body.shop.invite_code;
    expect((await signup({ username: "dupe", password: "password123", inviteCode: code })).status).toBe(409);
    // The same username in a different shop (new signup) is allowed — uniqueness is per shop.
    expect((await signup({ username: "dupe", password: "password123" })).status).toBe(201);
  });
  it("stores a bcrypt hash, not the password", async () => {
    await signup({ username: "hashed", password: "longenough1" });
    const row = (await pool.query("SELECT password_hash FROM users WHERE username='hashed'")).rows[0];
    expect(row.password_hash).not.toContain("longenough1");
    expect(row.password_hash).toMatch(/^\$2[aby]\$/);
  });
});

describe("signup: joining with an invite code", () => {
  it("joins the inviting shop as staff", async () => {
    const a = await signup({ username: "owner", password: "password123", shopName: "Owner Shop" });
    const code = (await request(app).get("/api/auth/me").set("Authorization", `Bearer ${a.body.token}`)).body.shop.invite_code;
    const s = await signup({ username: "helper", password: "password123", inviteCode: code });
    expect(s.status).toBe(201);
    expect(s.body.user.role).toBe("staff");
    expect(s.body.user.shopId).toBe(a.body.user.shopId);
  });
  it("invite codes are case-insensitive", async () => {
    const a = await signup({ username: "owner", password: "password123" });
    const code = (await request(app).get("/api/auth/me").set("Authorization", `Bearer ${a.body.token}`)).body.shop.invite_code;
    const r = await signup({ username: "helper1", password: "password123", inviteCode: code.toLowerCase() });
    expect(r.status).toBe(201);                       // lower-cased code is accepted...
    expect(r.body.user.shopId).toBe(a.body.user.shopId); // ...and lands in the SAME shop, not a new one
  });
  it("rejects a wrong code", async () => {
    expect((await signup({ username: "x1x", password: "password123", inviteCode: "NOPENOPE00" })).status).toBe(404);
  });
  it("a client cannot pick its role or shop", async () => {
    const a = await signup({ username: "owner", password: "password123" });
    const victim = await signup({ username: "victim", password: "password123" });
    const r = await signup({ username: "sneaky", password: "password123", role: "admin", shop_id: victim.body.user.shopId, shopId: victim.body.user.shopId });
    expect(r.body.user.role).toBe("admin"); // admin of its OWN new shop only
    expect(r.body.user.shopId).not.toBe(victim.body.user.shopId);
    expect(r.body.user.shopId).not.toBe(a.body.user.shopId);
  });
  it("staff never see the invite code; admin can rotate it", async () => {
    const a = await signup({ username: "owner", password: "password123" });
    const adminTok = a.body.token;
    const code = (await request(app).get("/api/auth/me").set("Authorization", `Bearer ${adminTok}`)).body.shop.invite_code;
    const s = await signup({ username: "helper", password: "password123", inviteCode: code });
    const staffMe = await request(app).get("/api/auth/me").set("Authorization", `Bearer ${s.body.token}`);
    expect(staffMe.body.shop.invite_code).toBeUndefined();
    expect((await request(app).post("/api/shop/invite/rotate").set("Authorization", `Bearer ${s.body.token}`)).status).toBe(403);
    const rot = await request(app).post("/api/shop/invite/rotate").set("Authorization", `Bearer ${adminTok}`);
    expect(rot.status).toBe(200);
    expect(rot.body.invite_code).not.toBe(code);
    expect((await signup({ username: "late1", password: "password123", inviteCode: code })).status).toBe(404); // old code dead
  });
});
