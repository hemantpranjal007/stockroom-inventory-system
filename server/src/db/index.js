import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import { config } from "../config/index.js";
import { SCHEMA } from "./schema.js";

if (config.dbPath !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(config.dbPath)), { recursive: true });

const db = new Database(config.dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

// CREATE TABLE IF NOT EXISTS never alters an existing table, so an older database would pass startup
// and then fail on the first query. Detect that up front and say exactly what to do.
const hasTable = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
const columns = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
for (const t of ["users", "products", "sales", "stock_movements"]) {
  if (hasTable(t) && !columns(t).includes("shop_id")) {
    db.close();
    throw new Error(
      `Database "${config.dbPath}" uses an older schema (table "${t}" has no shop_id). ` +
      `Delete the database files and restart:  Remove-Item server\\inventory.db*  then  npm run seed`
    );
  }
}

db.exec(SCHEMA);
export default db;
