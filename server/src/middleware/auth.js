import jwt from "jsonwebtoken";
import { config } from "../config/index.js";
import { unauthorized, forbidden } from "../utils/errors.js";

export const signToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role, name: user.username, shop: user.shop_id }, config.jwtSecret, { expiresIn: config.jwtTtl });

const verifyToken = (token, next, req) => {
  try {
    const p = jwt.verify(token, config.jwtSecret);
    if (!p.shop) return next(unauthorized("Session predates workspaces; please sign in again"));
    req.user = { id: p.sub, role: p.role, name: p.name, username: p.name, shopId: p.shop };
    next();
  } catch {
    next(unauthorized("Invalid or expired token"));
  }
};

/**
 * Standard header-only authentication. Used on all routes except the invoice PDF download.
 * Never reads req.query.token — a token in a query string is logged by proxies, servers and
 * browser history, so it must not be accepted on general API routes.
 */
export const authenticate = (req, _res, next) => {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return next(unauthorized());
  verifyToken(token, next, req);
};

/**
 * Authentication for the invoice PDF route only. Accepts the token from either the Authorization
 * header (API clients) or the ?token= query parameter (browser "open in new tab" links). The
 * query-param fallback must not be used on other routes — tokens in URLs end up in proxy logs,
 * server access logs and browser history.
 */
export const authenticateViaQueryOrHeader = (req, _res, next) => {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : req.query.token;
  if (!token) return next(unauthorized());
  verifyToken(token, next, req);
};

export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user?.role) ? next() : next(forbidden());
