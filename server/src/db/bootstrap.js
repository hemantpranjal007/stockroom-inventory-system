import db from "./index.js";
import { signup } from "../services/auth.service.js";

// Optional: pre-create an admin + shop from env (e.g. for a hosted deploy). With no env, nothing happens.
export const bootstrapAdmin = () => {
  if (db.prepare("SELECT COUNT(*) c FROM users").get().c > 0) return;
  const { ADMIN_USER, ADMIN_PASSWORD, SHOP_NAME } = process.env;
  if (!ADMIN_PASSWORD) return;
  signup({ username: ADMIN_USER || "admin", password: ADMIN_PASSWORD, shopName: SHOP_NAME || "Stockroom" });
  console.log(`Created initial admin "${ADMIN_USER || "admin"}"`);
};
