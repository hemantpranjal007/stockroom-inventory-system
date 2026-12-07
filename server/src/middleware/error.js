import { config } from "../config/index.js";
import { PG_UNIQUE_VIOLATION, isTransientDbError } from "../db/index.js";

export const errorHandler = (err, req, res, _next) => {
  if (err.status) return res.status(err.status).json({ error: err.message, details: err.details });
  // Postgres reports constraint failures via err.code, not message text (SQLite used a "UNIQUE..." string).
  if (err.code === PG_UNIQUE_VIOLATION) return res.status(409).json({ error: "Already exists" });
  if (isTransientDbError(err)) {
    console.error(`[503] ${req.method} ${req.originalUrl}\n`, err);
    return res.status(503).json({ error: "Database temporarily unavailable. Please try again." });
  }
  console.error(`[500] ${req.method} ${req.originalUrl}\n`, err);
  // Outside production, return the real message so the UI error banner is actionable.
  res.status(500).json({ error: config.env === "production" ? "Internal server error" : `Internal error: ${err.message}` });
};
