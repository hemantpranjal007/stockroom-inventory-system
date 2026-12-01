import express from "express";
import cors from "cors";
import helmet from "helmet";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { config } from "./config/index.js";
import db from "./db/index.js";
import routes from "./routes/index.js";
import { errorHandler } from "./middleware/error.js";

export const app = express();
app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: "100kb" }));

app.get("/healthz", (_q, r) => { db.prepare("SELECT 1").get(); r.json({ ok: true }); });
app.use("/api", routes);
app.use("/api", (_q, r) => r.status(404).json({ error: "Not found" }));

// Serve built React app when present (production image)
const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: "1h", index: false }));
  app.get(/^(?!\/api|\/healthz).*/, (_q, r) => r.sendFile(path.join(dist, "index.html")));
}

app.use(errorHandler);
export { db };
