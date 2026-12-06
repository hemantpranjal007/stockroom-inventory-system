import "dotenv/config";

export const config = {
  env: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 4000,
  // Neon / any hosted Postgres connection string. No SQLite fallback — this build is Postgres-only.
  // NODE_ENV=test checks DATABASE_URL_TEST FIRST. `.env.example` tells you to set both at once --
  // if this checked DATABASE_URL first, `npm test` would run against your real/dev database whenever
  // both vars happen to be set, silently wiping it on the next `reset()`. Order matters here.
  databaseUrl: process.env.NODE_ENV === "test"
    ? (process.env.DATABASE_URL_TEST || process.env.DATABASE_URL)
    : process.env.DATABASE_URL,
  // Neon requires TLS. Set PGSSL=disable for a local Postgres with no TLS.
  pgSsl: process.env.PGSSL !== "disable",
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

if (!config.jwtSecret) throw new Error("JWT_SECRET must be set in production");
if (!config.databaseUrl) throw new Error("DATABASE_URL must be set (DATABASE_URL_TEST when NODE_ENV=test)");
