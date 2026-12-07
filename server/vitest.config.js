import { defineConfig } from "vitest/config";
export default defineConfig({
  // fileParallelism: false — tests share a Postgres database and must not run in parallel across
  // files, or one file's reset() will truncate tables mid-transaction in another file's test.
  // DATABASE_URL_TEST (and JWT_SECRET if not in .env) must be set before running.
  test: {
    env: { NODE_ENV: "test" },
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // Use the forks pool so tests run in a plain Node.js worker process instead of Vite's
    // browser-like environment. This is required for native Node modules like pg.
    pool: "forks",
  },
});
