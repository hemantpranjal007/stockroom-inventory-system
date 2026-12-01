import { Router } from "express";
import { validate as v } from "../middleware/validate.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { S } from "./schemas.js";
import * as auth from "../services/auth.service.js";
import * as products from "../services/products.service.js";
import * as sales from "../services/sales.service.js";
import * as dash from "../services/dashboard.service.js";
import { streamInvoice } from "../services/invoice.service.js";

const h = (fn) => (req, res, next) => { try { fn(req, res, next); } catch (e) { next(e); } };
const admin = requireRole("admin");
const r = Router();

// ---- public ----
const authLimit = rateLimit({ windowMs: 60_000, max: 10 });
r.get("/healthz", h((_q, res) => res.json({ ok: true })));
r.post("/auth/signup", authLimit, v({ body: S.signup }), h((q, res) => res.status(201).json(auth.signup(q.valid.body))));
r.post("/auth/login", authLimit, v({ body: S.login }), h((q, res) => res.json(auth.login(q.valid.body.username, q.valid.body.password))));

// ---- everything below needs a valid token; req.user.shopId scopes every query ----
r.use(authenticate);
r.get("/auth/me", h((q, res) => res.json({ ...q.user, shop: auth.getShop(q.user.shopId, q.user.role === "admin") })));

// team (admin): list members, add one, rotate the invite code
r.get("/users", admin, h((q, res) => res.json(auth.listUsers(q.user.shopId))));
r.post("/users", admin, v({ body: S.createUser }), h((q, res) => res.status(201).json(auth.createUser(q.user.shopId, q.valid.body))));
r.post("/shop/invite/rotate", admin, h((q, res) => res.json(auth.rotateInviteCode(q.user.shopId))));

// products: staff read, admin write
r.get("/products", v({ query: S.productSearch }), h((q, res) => res.json(products.list(q.user.shopId, q.valid.query.q))));
r.get("/low-stock", h((q, res) => res.json(products.lowStock(q.user.shopId))));
r.post("/products", admin, v({ body: S.productCreate }), h((q, res) => res.status(201).json(products.create(q.user.shopId, q.valid.body, q.user.id))));
r.put("/products/:id", admin, v({ params: S.idParam, body: S.productUpdate }), h((q, res) => res.json(products.update(q.user.shopId, q.valid.params.id, q.valid.body))));
r.delete("/products/:id", admin, v({ params: S.idParam }), h((q, res) => { products.remove(q.user.shopId, q.valid.params.id); res.json({ ok: true }); }));
r.post("/products/:id/stock", admin, v({ params: S.idParam, body: S.stockAdjust }),
  h((q, res) => res.json(products.adjustStock(q.user.shopId, q.valid.params.id, q.valid.body.delta, q.valid.body.reason, q.user.id))));
r.get("/products/:id/movements", v({ params: S.idParam }), h((q, res) => res.json(products.movements(q.user.shopId, q.valid.params.id))));

// sales: staff and admin
r.post("/sales", v({ body: S.saleCreate }), h((q, res) => {
  const { sale, replay } = sales.create(q.user.shopId, q.valid.body, q.user.id);
  res.status(replay ? 200 : 201).json(sale);
}));
r.get("/sales", v({ query: S.saleList }), h((q, res) => res.json(sales.list(q.user.shopId, q.valid.query))));
r.get("/sales/:id", v({ params: S.idParam }), h((q, res) => res.json(sales.get(q.user.shopId, q.valid.params.id))));
r.get("/sales/:id/invoice", v({ params: S.idParam }), h((q, res) => {
  streamInvoice(sales.get(q.user.shopId, q.valid.params.id), res, auth.getShop(q.user.shopId, false).name);
}));

r.get("/dashboard", v({ query: S.dashboard }), h((q, res) => res.json(dash.summary(q.user.shopId, q.valid.query.days))));

export default r;
