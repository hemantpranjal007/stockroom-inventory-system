import bcrypt from "bcryptjs";
import crypto from "crypto";
import { query, withTransaction, PG_UNIQUE_VIOLATION } from "../db/index.js";
import { signToken } from "../middleware/auth.js";
import { unauthorized, conflict, notFound } from "../utils/errors.js";

const DUMMY = "$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidi";
const publicUser = (u) => ({ id: u.id, username: u.username, role: u.role, shopId: u.shop_id });
const newInviteCode = () => crypto.randomBytes(5).toString("hex").toUpperCase(); // 10 hex chars

const insertUser = async (queryFn, shopId, username, password, role) => {
  try {
    const hash = await bcrypt.hash(password, 10);
    const { rows } = await queryFn(
      "INSERT INTO users(shop_id,username,password_hash,role) VALUES($1,$2,$3,$4) RETURNING *",
      [shopId, username, hash, role]
    );
    return rows[0];
  } catch (e) {
    if (e.code === PG_UNIQUE_VIOLATION) throw conflict("Username taken");
    throw e;
  }
};

const shopOf = async (queryFn, id) => {
  const { rows } = await queryFn("SELECT id,name,invite_code FROM shops WHERE id=$1", [id]);
  return rows[0];
};

export const login = async (username, password, shopId) => {
  // Fetch ALL rows matching this username (not just one). With per-shop uniqueness there can be
  // multiple — one per shop that has a user with that name.
  const { rows } = await query(
    "SELECT * FROM users WHERE username=$1" + (shopId != null ? " AND shop_id=$2" : ""),
    shopId != null ? [username, shopId] : [username]
  );

  // ── Ambiguous: multiple shops share this username and no shopId was given ──────────────────
  // Return enough for the client to show a shop-picker without leaking any credential data.
  if (rows.length > 1) {
    const shopIds = rows.map((r) => r.shop_id);
    const { rows: shops } = await query(
      `SELECT id, name FROM shops WHERE id = ANY($1)`,
      [shopIds]
    );
    // Signal ambiguity as a special value; the route turns this into HTTP 300.
    return { ambiguous: true, shops: shops.map((s) => ({ id: s.id, name: s.name })) };
  }

  const u = rows[0];
  // Always run bcrypt even when no row was found — equal-time response prevents user enumeration.
  const ok = await bcrypt.compare(password, u?.password_hash || DUMMY);
  if (!u || !ok) throw unauthorized("Invalid credentials");
  const shop = await shopOf(query, u.shop_id);
  return { token: signToken(u), user: publicUser(u), shop: { id: u.shop_id, name: shop.name } };
};

/**
 * Signup has two modes:
 *  - no inviteCode: create a brand-new private shop; this user is its admin.
 *  - inviteCode:    join that shop as staff (the admin shares the code).
 * The client can never choose a role or a shop id directly.
 */
export const signup = ({ username, password, shopName, inviteCode }) =>
  withTransaction(async (db) => {
    // db is a pg Client inside a transaction; wrap its .query method to match the queryFn signature
    const dbQuery = (text, params) => db.query(text, params);
    let shop, role;
    if (inviteCode) {
      const { rows } = await dbQuery("SELECT * FROM shops WHERE invite_code=$1", [inviteCode.trim().toUpperCase()]);
      shop = rows[0];
      if (!shop) throw notFound("Invalid invite code");
      role = "staff";
    } else {
      const { rows } = await dbQuery(
        "INSERT INTO shops(name, invite_code) VALUES($1,$2) RETURNING *",
        [shopName?.trim() || `${username}'s shop`, newInviteCode()]
      );
      shop = rows[0];
      role = "admin";
    }
    const u = await insertUser(dbQuery, shop.id, username, password, role);
    return { token: signToken(u), user: publicUser(u), shop: { id: shop.id, name: shop.name } };
  });

// Admin-created accounts always land in the caller's own shop.
export const createUser = async (shopId, { username, password, role }) =>
  publicUser(await insertUser(query, shopId, username, password, role));

export const listUsers = async (shopId) => {
  const { rows } = await query("SELECT id,username,role,created_at FROM users WHERE shop_id=$1 ORDER BY id", [shopId]);
  return rows;
};

export const getShop = async (shopId, includeInvite) => {
  const s = await shopOf(query, shopId);
  return includeInvite ? s : { id: s.id, name: s.name };
};
export const rotateInviteCode = async (shopId) => {
  await query("UPDATE shops SET invite_code=$1 WHERE id=$2", [newInviteCode(), shopId]);
  return shopOf(query, shopId);
};
