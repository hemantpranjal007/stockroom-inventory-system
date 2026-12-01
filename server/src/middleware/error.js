import { config } from "../config/index.js";

export const errorHandler = (err, req, res, _next) => {
  if (err.status) return res.status(err.status).json({ error: err.message, details: err.details });
  if (String(err.message).includes("UNIQUE")) return res.status(409).json({ error: "Already exists" });
  console.error(`[500] ${req.method} ${req.originalUrl}\n`, err);
  // Outside production, return the real message so the UI error banner is actionable.
  res.status(500).json({ error: config.env === "production" ? "Internal server error" : `Internal error: ${err.message}` });
};
