import express from "express";
import cors from "cors";
import helmet from "helmet";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { config } from "./config/index.js";
import { query, ready } from "./db/index.js";
import routes from "./routes/index.js";
import { errorHandler } from "./middleware/error.js";

export const app = express();
app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: "100kb" }));

// Gate every request on schema readiness. On a serverless cold start this await resolves almost
// instantly after the first invocation (the result is cached by db/index.js); it only does real work
// once per container lifetime, not once per request.
app.use(async (_req, res, next) => {
  try { await ready(); next(); } catch (e) { res.status(503).json({ error: "Database not ready: " + e.message }); }
});

app.get("/healthz", async (_q, r, next) => {
  try {
    await query("SELECT 1");
    r.json({ ok: true });
  } catch (e) {
    next(e);
  }
});
app.use("/api", routes);
app.use("/api", (_q, r) => r.status(404).json({ error: "Not found" }));

// Single-port Docker/Fly/Render fallback: serve the built client if it exists alongside this service.
// In the Vercel split deploy, client/dist never exists on the server service's filesystem, so this
// block is simply inert there — routing is handled by the top-level rewrites instead.
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: "1h", index: false }));
  app.get(/^(?!\/api|\/healthz).*/, (_q, r) => r.sendFile(path.join(dist, "index.html")));
}

app.use(errorHandler);

// Vercel's zero-config Express detection wants a default export (or an app.listen call) in one of a
// fixed set of filenames. This project has both src/app.js (no listen) and src/index.js (listen, for
// local/Docker/Fly/Render) -- two valid candidates with no documented tie-break order I can verify.
// vercel.json pins the entrypoint to this file explicitly instead of relying on that auto-detection.
export default app;
