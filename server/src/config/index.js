import "dotenv/config";

const isTest = process.env.NODE_ENV === "test";

export const config = {
  env: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 4000,
  dbPath: process.env.DB_PATH || (isTest ? ":memory:" : "inventory.db"),
  // A random secret per boot in dev/test is fine; production MUST set one.
  jwtSecret: process.env.JWT_SECRET || (process.env.NODE_ENV === "production" ? null : "dev-only-secret-change-me"),
  jwtTtl: process.env.JWT_TTL || "8h",
  corsOrigin: process.env.CORS_ORIGIN || true,
  shop: {
    name: process.env.SHOP_NAME || "Stockroom",
    address: process.env.SHOP_ADDRESS || "",
    invoicePrefix: process.env.INVOICE_PREFIX || "INV",
    currency: process.env.CURRENCY || "INR",
  },
};

if (!config.jwtSecret) {
  throw new Error("JWT_SECRET must be set in production");
}
