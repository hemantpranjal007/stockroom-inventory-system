import { Router } from "express";
import multer from "multer";
import { validate as v } from "../middleware/validate.js";
import { authenticate, authenticateViaQueryOrHeader, requireRole } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";
import { S } from "./schemas.js";
import * as auth from "../services/auth.service.js";
import * as products from "../services/products.service.js";
import * as sales from "../services/sales.service.js";
import * as dash from "../services/dashboard.service.js";
import { importProducts } from "../services/import.service.js";
import { streamInvoice } from "../services/invoice.service.js";
import { badRequest } from "../utils/errors.js";

// Every service call below is now async (Postgres). A plain `try { fn() } catch` does NOT see a
// rejected promise — only a synchronous throw — so this wrapper awaits the handler and routes a
// rejection to `next(e)` itself. Getting this wrong would mean every error silently hangs the request
// instead of returning a response.
const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const admin = requireRole("admin");
const r = Router();

// multer: memory storage, 5 MB limit, CSV/XLSX only
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /\.(csv|xlsx|xls)$/i.test(file.originalname);
    cb(ok ? null : new Error("Only .csv and .xlsx files are accepted"), ok);
  },
});

// ---- public ----
const authLimit = rateLimit({ windowMs: 60_000, max: 10 });
r.get("/healthz", h((_q, res) => res.json({ ok: true })));
r.post("/auth/signup", authLimit, v({ body: S.signup }), h(async (q, res) => res.status(201).json(await auth.signup(q.valid.body))));
r.post("/auth/login", authLimit, v({ body: S.login }), h(async (q, res) => {
  const { username, password, shopId } = q.valid.body;
  const result = await auth.login(username, password, shopId);
  // When login() cannot determine which shop's user to authenticate (same username in multiple shops
  // and no shopId supplied), it returns { ambiguous: true, shops:[{id,name}] } instead of a token.
  // HTTP 300 (Multiple Choices) signals "pick one and retry" without implying auth success or failure.
  if (result.ambiguous) return res.status(300).json(result);
  res.json(result);
}));

// Invoice PDF: registered before the authenticate middleware so it can use its own middleware that
// also accepts a ?token= query parameter (needed for "open in new tab" browser links). All other
// routes use header-only authentication via the r.use(authenticate) below.
r.get("/sales/:id/invoice", authenticateViaQueryOrHeader, v({ params: S.idParam }), h(async (q, res) => {
  streamInvoice(await sales.get(q.user.shopId, q.valid.params.id), res, (await auth.getShop(q.user.shopId, false)).name);
}));

// ---- everything below needs a valid token; req.user.shopId scopes every query ----
r.use(authenticate);
r.get("/auth/me", h(async (q, res) => res.json({ ...q.user, shop: await auth.getShop(q.user.shopId, q.user.role === "admin") })));

// team (admin): list members, add one, rotate the invite code
r.get("/users", admin, h(async (q, res) => res.json(await auth.listUsers(q.user.shopId))));
r.post("/users", admin, v({ body: S.createUser }), h(async (q, res) => res.status(201).json(await auth.createUser(q.user.shopId, q.valid.body))));
r.post("/shop/invite/rotate", admin, h(async (q, res) => res.json(await auth.rotateInviteCode(q.user.shopId))));

// products: staff read, admin write
r.get("/products", v({ query: S.productSearch }), h(async (q, res) => res.json(await products.list(q.user.shopId, q.valid.query.q))));
r.get("/low-stock", h(async (q, res) => res.json(await products.lowStock(q.user.shopId))));
r.post("/products", admin, v({ body: S.productCreate }), h(async (q, res) => res.status(201).json(await products.create(q.user.shopId, q.valid.body, q.user.id))));
r.post("/products/import", admin, (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (err) return next(badRequest(err.message));
    next();
  });
}, h(async (req, res) => {
  if (!req.file) throw badRequest("No file attached. Send the file as form-data with field name 'file'.");
  const result = await importProducts(req.user.shopId, req.file.buffer, req.file.originalname, req.user.id);
  res.status(200).json(result);
}));
r.put("/products/:id", admin, v({ params: S.idParam, body: S.productUpdate }), h(async (q, res) => res.json(await products.update(q.user.shopId, q.valid.params.id, q.valid.body))));
r.delete("/products/:id", admin, v({ params: S.idParam }), h(async (q, res) => { await products.remove(q.user.shopId, q.valid.params.id); res.json({ ok: true }); }));
r.post("/products/:id/stock", admin, v({ params: S.idParam, body: S.stockAdjust }),
  h(async (q, res) => res.json(await products.adjustStock(q.user.shopId, q.valid.params.id, q.valid.body.delta, q.valid.body.reason, q.user.id))));
r.get("/products/:id/movements", v({ params: S.idParam }), h(async (q, res) => res.json(await products.movements(q.user.shopId, q.valid.params.id))));

// sales: staff and admin
r.post("/sales", v({ body: S.saleCreate }), h(async (q, res) => {
  const { sale, replay } = await sales.create(q.user.shopId, q.valid.body, q.user.id);
  res.status(replay ? 200 : 201).json(sale);
}));
r.get("/sales", v({ query: S.saleList }), h(async (q, res) => res.json(await sales.list(q.user.shopId, q.valid.query))));
r.get("/sales/:id", v({ params: S.idParam }), h(async (q, res) => res.json(await sales.get(q.user.shopId, q.valid.params.id))));

r.get("/dashboard", v({ query: S.dashboard }), h(async (q, res) => res.json(await dash.summary(q.user.shopId, q.valid.query.days))));

export default r;
