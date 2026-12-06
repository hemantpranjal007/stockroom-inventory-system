// Local/Docker/Fly/Render entrypoint only. Vercel's serverless service uses the root-level
// index.js instead (no app.listen there). Boot is wrapped so a startup failure prints ONE readable
// reason instead of a raw stack buried in watch output.
const fail = (stage, e) => {
  console.error(`\n[startup failed at: ${stage}]\n${e?.message || e}\n`);
  if (/ECONNREFUSED|ENOTFOUND|getaddrinfo/.test(String(e?.message)))
    console.error("Hint: can't reach Postgres. Check DATABASE_URL in server/.env (and that the DB is running / the Neon branch is awake).\n");
  if (/password authentication failed|28P01/.test(String(e?.message) + String(e?.code)))
    console.error("Hint: DATABASE_URL has the wrong username/password.\n");
  process.exit(1);
};

let mod;
try {
  mod = {
    app: await import("./app.js"),
    config: await import("./config/index.js"),
    boot: await import("./db/bootstrap.js"),
    db: await import("./db/index.js"),
  };
} catch (e) { fail("loading modules", e); }

const { app } = mod.app;
const { config } = mod.config;
const { pool, ready } = mod.db;

try { await ready(); await mod.boot.bootstrapAdmin(); } catch (e) { fail("database init / bootstrap admin", e); }

const server = app.listen(config.port, () =>
  console.log(`Listening on :${config.port} (${config.env}) | db: Postgres (DATABASE_URL set)`));
server.on("error", (e) =>
  fail("binding port", e.code === "EADDRINUSE" ? new Error(`Port ${config.port} is already in use. Stop the other server (Get-Process node | Stop-Process -Force).`) : e));

const stop = () => server.close(() => { pool.end(); process.exit(0); });
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
