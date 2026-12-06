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
  idleTimeoutMillis: 30_000,
});

export const query = (text, params) => pool.query(text, params);

// Transactional unit of work. Pass a callback that receives a CLIENT (not the pool) and use that same
// client for every query inside — querying the pool directly inside a transaction would run on a
// DIFFERENT connection and escape the transaction silently.
export const withTransaction = async (fn) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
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
    readyPromise = pool.query(SCHEMA).catch((e) => { readyPromise = null; throw e; });
  }
  return readyPromise;
};
