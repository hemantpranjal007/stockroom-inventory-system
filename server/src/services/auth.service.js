import bcrypt from "bcryptjs";
import crypto from "crypto";
import db from "../db/index.js";
import { signToken } from "../middleware/auth.js";
import { unauthorized, conflict, notFound } from "../utils/errors.js";

const DUMMY = "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidi";
const publicUser = (u) => ({ id: u.id, username: u.username, role: u.role, shopId: u.shop_id });
const newInviteCode = () => crypto.randomBytes(5).toString("hex").toUpperCase(); // 10 hex chars

const insertUser = (shopId, username, password, role) => {
  try {
    const r = db.prepare("INSERT INTO users(shop_id,username,password_hash,role) VALUES(?,?,?,?)")
      .run(shopId, username, bcrypt.hashSync(password, 10), role);
    return db.prepare("SELECT * FROM users WHERE id=?").get(r.lastInsertRowid);
  } catch (e) {
    if (String(e.message).includes("UNIQUE")) throw conflict("Username taken");
    throw e;
  }
};

const shopOf = (id) => db.prepare("SELECT id,name,invite_code FROM shops WHERE id=?").get(id);

export const login = (username, password) => {
  const u = db.prepare("SELECT * FROM users WHERE username=?").get(username);
  const ok = bcrypt.compareSync(password, u?.password_hash || DUMMY); // compare on miss: equal timing
  if (!u || !ok) throw unauthorized("Invalid credentials");
  return { token: signToken(u), user: publicUser(u), shop: { id: u.shop_id, name: shopOf(u.shop_id).name } };
};

/**
 * Signup has two modes:
 *  - no inviteCode: create a brand-new private shop; this user is its admin.
 *  - inviteCode:    join that shop as staff (the admin shares the code).
 * The client can never choose a role or a shop id directly.
 */
export const signup = ({ username, password, shopName, inviteCode }) =>
  db.transaction(() => {
    let shop, role;
    if (inviteCode) {
      shop = db.prepare("SELECT * FROM shops WHERE invite_code=?").get(inviteCode.trim().toUpperCase());
      if (!shop) throw notFound("Invalid invite code");
      role = "staff";
    } else {
      const r = db.prepare("INSERT INTO shops(name,invite_code) VALUES(?,?)")
        .run(shopName?.trim() || `${username}'s shop`, newInviteCode());
      shop = db.prepare("SELECT * FROM shops WHERE id=?").get(r.lastInsertRowid);
      role = "admin";
    }
    const u = insertUser(shop.id, username, password, role);
    return { token: signToken(u), user: publicUser(u), shop: { id: shop.id, name: shop.name } };
  })();

// Admin-created accounts always land in the caller's own shop.
export const createUser = (shopId, { username, password, role }) => publicUser(insertUser(shopId, username, password, role));
export const listUsers = (shopId) =>
  db.prepare("SELECT id,username,role,created_at FROM users WHERE shop_id=? ORDER BY id").all(shopId);

export const getShop = (shopId, includeInvite) => {
  const s = shopOf(shopId);
  return includeInvite ? s : { id: s.id, name: s.name };
};
export const rotateInviteCode = (shopId) => {
  db.prepare("UPDATE shops SET invite_code=? WHERE id=?").run(newInviteCode(), shopId);
  return shopOf(shopId);
};
