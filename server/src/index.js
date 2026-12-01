// Boot is wrapped so a startup failure prints ONE readable reason instead of a raw stack buried in watch output.
const fail = (stage, e) => {
  console.error(`\n[startup failed at: ${stage}]\n${e?.message || e}\n`);
  if (e?.code === "ERR_DLOPEN_FAILED" || /better_sqlite3|NODE_MODULE_VERSION/.test(String(e?.message)))
    console.error("Hint: the native SQLite module does not match this Node version. Run:  npm rebuild better-sqlite3  (or reinstall with Node 20 LTS)\n");
  if (/EPERM|EBUSY|EACCES|SQLITE_(BUSY|CANTOPEN|READONLY)/.test(String(e?.message) + String(e?.code)))
    console.error("Hint: the database file is locked or not writable. Close other node processes / DB viewers and check DB_PATH in server/.env\n");
  process.exit(1);
};

let mod;
try {
  mod = {
    app: await import("./app.js"),
    config: await import("./config/index.js"),
    boot: await import("./db/bootstrap.js"),
  };
} catch (e) { fail("loading modules / opening database", e); }

const { app, db } = mod.app;
const { config } = mod.config;

try { mod.boot.bootstrapAdmin(); } catch (e) { fail("bootstrap admin", e); }

const server = app.listen(config.port, () =>
  console.log(`Listening on :${config.port} (${config.env}) | db: ${config.dbPath}`));
server.on("error", (e) =>
  fail("binding port", e.code === "EADDRINUSE" ? new Error(`Port ${config.port} is already in use. Stop the other server (Get-Process node | Stop-Process -Force).`) : e));

const stop = () => server.close(() => { db.close(); process.exit(0); });
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
