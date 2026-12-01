import request from "supertest";
import { app, db } from "../src/app.js";

export { app, db };
export const reset = () =>
  db.exec("DELETE FROM sale_items; DELETE FROM sales; DELETE FROM stock_movements; DELETE FROM products; DELETE FROM users; DELETE FROM shops;");

const wrap = (t) => ({
  token: t,
  get: (u) => request(app).get(u).set("Authorization", `Bearer ${t}`),
  post: (u, b) => request(app).post(u).set("Authorization", `Bearer ${t}`).send(b),
  put: (u, b) => request(app).put(u).set("Authorization", `Bearer ${t}`).send(b),
  del: (u) => request(app).delete(u).set("Authorization", `Bearer ${t}`),
});

export const signup = (b) => request(app).post("/api/auth/signup").send(b);

/** Creates a shop (admin) and a staff member via its invite code. */
export const makeShop = async (name = "alice") => {
  const a = await signup({ username: name, password: "password123", shopName: `${name} shop` });
  const code = (await wrap(a.body.token).get("/api/auth/me")).body.shop.invite_code;
  const s = await signup({ username: `${name}_staff`, password: "password123", inviteCode: code });
  return { admin: wrap(a.body.token), staff: wrap(s.body.token), shopId: a.body.shop.id, code };
};

/** Backwards-compatible: one shop with admin + staff. */
export const makeUsers = async () => {
  const s = await makeShop("boss");
  return { admin: s.admin.token, staff: s.staff.token, as: (t) => (t === s.admin.token ? s.admin : s.staff) };
};

let n = 0;
export const mk = async (api, o = {}) =>
  (await api.post("/api/products", {
    sku: `S${++n}`, name: "Widget", cost_paise: 6000, price_paise: 10000, stock: 10, reorder_level: 3, ...o,
  })).body;

export const stockOf = (id) => db.prepare("SELECT stock FROM products WHERE id=?").get(id).stock;
export const count = (t) => db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
