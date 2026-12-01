import jwt from "jsonwebtoken";
import { config } from "../config/index.js";
import { unauthorized, forbidden } from "../utils/errors.js";

export const signToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role, name: user.username, shop: user.shop_id }, config.jwtSecret, { expiresIn: config.jwtTtl });

// shopId comes ONLY from the signed token. No request parameter can ever choose the tenant.
export const authenticate = (req, _res, next) => {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : req.query.token; // query token only for PDF links
  if (!token) return next(unauthorized());
  try {
    const p = jwt.verify(token, config.jwtSecret);
    if (!p.shop) return next(unauthorized("Session predates workspaces; please sign in again"));
    req.user = { id: p.sub, role: p.role, name: p.name, shopId: p.shop };
    next();
  } catch {
    next(unauthorized("Invalid or expired token"));
  }
};

export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.user?.role) ? next() : next(forbidden());
