import pg from "pg";
import { config } from "../config/index.js";
import { SCHEMA } from "./schema.js";

const { Pool } = pg;

// Serverless-friendly pool: each Lambda-style invocation holds few/short-lived connections. Neon's own
// pooled endpoint (the connection string you get from Neon's "Pooled connection" tab) handles the rest,
// so keep this pool small rather than relying on it alone to manage concurrency.
export const pool = new Pool({
  connectionString: config.databaseUrl,
  ssl: config.pgSsl ? { rejectUnauthorized: false } : false,
  max: config.env === "production" ? 3 : 10,
  idleTimeoutMillis: 15_000,
  connectionTimeoutMillis: 25_000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10_000,
});

// Prevent unhandled 'error' events on idle clients from crashing the process when Neon/PgBouncer
// closes an idle TCP connection.
pool.on("error", (err) => {
  console.error("[pg pool idle error]", err?.message || err);
});

const TRANSIENT_CODES = new Set([
  "ECONNRESET", "EPIPE", "ETIMEDOUT", "ECONNABORTED",
  "57P01", "57P02", "57P03", "08000", "08003", "08006",
]);
const TRANSIENT_MSG = /ECONNRESET|EPIPE|ETIMEDOUT|socket hang up|Connection terminated|connection timeout|timeout expired|Client has encountered a connection error|terminating connection due to administrator command/i;

export const isTransientDbError = (err) => {
  for (let cur = err; cur; cur = cur.cause) {
    if (TRANSIENT_CODES.has(cur.code) || TRANSIENT_MSG.test(String(cur.message || ""))) {
      return true;
    }
  }
  return false;
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const retryTransient = async (fn, attempts = 3) => {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      if (!isTransientDbError(e) || i === attempts - 1) throw e;
      await sleep(50 * (i + 1));
    }
  }
  throw lastErr;
};

// Automatically retry read-only SELECT queries on transient pooled socket resets (e.g. Neon idle drop).
export const query = (text, params) => {
  if (typeof text === "string" && /^\s*SELECT\b/i.test(text)) {
    return retryTransient(() => pool.query(text, params));
  }
  return pool.query(text, params);
};

// Transactional unit of work. Pass a callback that receives a CLIENT (not the pool) and use that same
// client for every query inside — querying the pool directly inside a transaction would run on a
// DIFFERENT connection and escape the transaction silently.
export const withTransaction = async (fn) => {
  const client = await retryTransient(async () => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      return c;
    } catch (e) {
      c.release(true);
      throw e;
    }
  });
  let broken = false;
  try {
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    broken = isTransientDbError(e);
    try { await client.query("ROLLBACK"); } catch { broken = true; }
    throw e;
  } finally {
    client.release(broken);
  }
};

// Postgres unique_violation / check_violation codes, used by services and the error handler to turn a
// constraint failure into a clean 4xx instead of a raw 500.
export const PG_UNIQUE_VIOLATION = "23505";
export const PG_CHECK_VIOLATION = "23514";

// Run once per cold start (or once locally), cached so concurrent requests during a cold start don't
// race to run DDL twice. `CREATE TABLE IF NOT EXISTS` is itself idempotent, but this still avoids N
// parallel DDL round-trips on the very first request after a deploy.
let readyPromise = null;
export const ready = () => {
  if (!readyPromise) {
    readyPromise = retryTransient(() => pool.query(SCHEMA)).catch((e) => { readyPromise = null; throw e; });
  }
  return readyPromise;
};
