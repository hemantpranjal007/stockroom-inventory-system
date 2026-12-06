import { parse as parseCsv } from "csv-parse/sync";
import * as XLSX from "xlsx";
import { withTransaction, PG_UNIQUE_VIOLATION } from "../db/index.js";
import { S } from "../routes/schemas.js";

/**
 * rupeesToPaise: replicate the client's Math.round(parseFloat(v) * 100) exactly so money values are
 * always consistent regardless of whether a row came from the API form or a CSV/XLSX import.
 */
const rupeesToPaise = (v) => Math.round(parseFloat(v) * 100);

/**
 * normaliseHeaders: strip whitespace, lowercase, map common aliases.
 * "Cost Price" -> "cost", "Reorder Level" -> "reorder_level", etc.
 */
const ALIASES = {
  "cost price": "cost",
  "selling price": "price",
  "sale price": "price",
  "reorder level": "reorder_level",
  "reorder": "reorder_level",
  "qty": "stock",
  "quantity": "stock",
};
const normaliseHeader = (h) => {
  const lower = String(h).trim().toLowerCase().replace(/\s+/g, " ");
  return ALIASES[lower] ?? lower.replace(/\s+/g, "_");
};

/**
 * parseFile: accepts a Buffer and its original filename, returns an array of plain objects whose
 * keys have been normalised to lowercase_with_underscores. Supports .csv, .xlsx, .xls.
 */
export const parseFile = (buffer, originalname) => {
  const ext = (originalname.split(".").pop() || "").toLowerCase();
  let rows;
  if (ext === "csv" || ext === "txt") {
    // csv-parse sync: returns array of objects when columns:true
    rows = parseCsv(buffer, { columns: true, skip_empty_lines: true, trim: true, bom: true });
  } else if (ext === "xlsx" || ext === "xls") {
    const wb = XLSX.read(buffer, { type: "buffer" });
    const ws = wb.Sheets[wb.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json(ws, { defval: "" });
  } else {
    throw new Error(`Unsupported file type ".${ext}". Upload a .csv or .xlsx file.`);
  }
  // Normalise header keys on every row
  return rows.map((r) => {
    const out = {};
    for (const [k, v] of Object.entries(r)) out[normaliseHeader(k)] = v;
    return out;
  });
};

/**
 * importProducts: parse → validate per-row → upsert in one transaction.
 *
 * Valid rows are processed atomically. Invalid rows (Zod failures) are collected and skipped.
 * A hard DB error on a valid row is also captured per-row (the transaction is still rolled back
 * entirely in that case since we can't partially commit — the caller gets the error array back).
 *
 * Upsert semantics:
 *   - New SKU for this shop: INSERT product + stock_movements(reason='opening').
 *   - Existing SKU for this shop: UPDATE name/category/cost/price/reorder_level.
 *     Stock: if the file's stock value differs from current stock, INSERT a stock_movements row
 *     with reason='import' and delta=(new - old), keeping the ledger accurate.
 *
 * Returns { created, updated, errors }.
 */
export const importProducts = async (shopId, buffer, originalname, userId) => {
  let rawRows;
  try {
    rawRows = parseFile(buffer, originalname);
  } catch (e) {
    throw Object.assign(new Error(e.message), { status: 400 });
  }

  if (!rawRows.length) {
    return { created: 0, updated: 0, errors: [{ row: 0, message: "File is empty or has no data rows" }] };
  }

  // Validate each row up front with Zod; collect errors, keep valid ones.
  const validRows = [];
  const errors = [];

  for (let i = 0; i < rawRows.length; i++) {
    const rowNum = i + 2; // 1-based + 1 for header = row 2 is first data row
    const result = S.importRow.safeParse(rawRows[i]);
    if (!result.success) {
      const msg = result.error.issues.map((iss) => `${iss.path.join(".") || "row"}: ${iss.message}`).join("; ");
      errors.push({ row: rowNum, message: msg });
    } else {
      validRows.push({ rowNum, data: result.data });
    }
  }

  if (!validRows.length) {
    return { created: 0, updated: 0, errors };
  }

  let created = 0;
  let updated = 0;

  try {
    await withTransaction(async (db) => {
      const dbQuery = (text, params) => db.query(text, params);

      for (const { rowNum, data } of validRows) {
        const cost_paise = rupeesToPaise(data.cost);
        const price_paise = rupeesToPaise(data.price);

        // Look up existing product by SKU within this shop
        const existing = (await dbQuery(
          "SELECT id, stock FROM products WHERE shop_id=$1 AND sku=$2",
          [shopId, data.sku]
        )).rows[0];

        if (!existing) {
          // INSERT new product
          let newProduct;
          try {
            const r = await dbQuery(
              `INSERT INTO products(shop_id,sku,name,category,cost_paise,price_paise,stock,reorder_level)
               VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
              [shopId, data.sku, data.name, data.category, cost_paise, price_paise, data.stock, data.reorder_level]
            );
            newProduct = r.rows[0];
          } catch (e) {
            if (e.code === PG_UNIQUE_VIOLATION) {
              errors.push({ row: rowNum, message: `SKU "${data.sku}" already exists (concurrent insert)` });
              continue;
            }
            throw e;
          }
          if (data.stock > 0) {
            await dbQuery(
              "INSERT INTO stock_movements(shop_id,product_id,delta,reason,created_by) VALUES($1,$2,$3,'opening',$4)",
              [shopId, newProduct.id, data.stock, userId ?? null]
            );
          }
          created++;
        } else {
          // UPDATE existing product (name, category, cost, price, reorder_level only)
          await dbQuery(
            `UPDATE products SET name=$1,category=$2,cost_paise=$3,price_paise=$4,reorder_level=$5
             WHERE id=$6 AND shop_id=$7`,
            [data.name, data.category, cost_paise, price_paise, data.reorder_level, existing.id, shopId]
          );

          // Reconcile stock via a movement entry if the import value differs from current stock.
          const delta = data.stock - existing.stock;
          if (delta !== 0) {
            await dbQuery(
              "UPDATE products SET stock = stock + $1 WHERE id=$2 AND shop_id=$3",
              [delta, existing.id, shopId]
            );
            await dbQuery(
              "INSERT INTO stock_movements(shop_id,product_id,delta,reason,created_by) VALUES($1,$2,$3,'import',$4)",
              [shopId, existing.id, delta, userId ?? null]
            );
          }
          updated++;
        }
      }
    });
  } catch (e) {
    // Unexpected DB error — transaction rolled back; propagate so the route returns 500.
    throw e;
  }

  return { created, updated, errors };
};
