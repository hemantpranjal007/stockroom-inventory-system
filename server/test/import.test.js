import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { app, pool, reset, makeUsers, makeShop } from "./helpers.js";

let adminToken, staffToken;
beforeEach(async () => {
  await reset();
  const u = await makeUsers();
  adminToken = u.admin;
  staffToken = u.staff;
});

/** Fire a multipart upload as the given bearer token. */
const upload = (token, buf, filename) =>
  request(app)
    .post("/api/products/import")
    .set("Authorization", `Bearer ${token}`)
    .attach("file", buf, { filename, contentType: "text/csv" });

const csvBuf = (rows) =>
  Buffer.from(["sku,name,category,cost,price,stock,reorder_level", ...rows].join("\n"));

describe("POST /api/products/import", () => {
  it("403 for staff users", async () => {
    const r = await upload(staffToken, csvBuf(["SKU1,Widget,Tools,100,150,10,3"]), "products.csv");
    expect(r.status).toBe(403);
  });

  it("400 when no file is attached", async () => {
    const r = await request(app)
      .post("/api/products/import")
      .set("Authorization", `Bearer ${adminToken}`)
      .set("Content-Type", "application/json")
      .send({});
    expect(r.status).toBe(400);
  });

  it("400 for a disallowed file type", async () => {
    const r = await request(app)
      .post("/api/products/import")
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("file", Buffer.from("bad"), { filename: "data.json", contentType: "application/json" });
    expect(r.status).toBe(400);
  });

  it("creates new products from a valid CSV", async () => {
    const csv = csvBuf([
      "SKU-A,Alpha Widget,Tools,100.00,199.50,20,5",
      "SKU-B,Beta Gadget,Electronics,50,99,10,2",
    ]);
    const r = await upload(adminToken, csv, "products.csv");
    expect(r.status).toBe(200);
    expect(r.body.created).toBe(2);
    expect(r.body.updated).toBe(0);
    expect(r.body.errors).toHaveLength(0);

    // Products exist in the DB with correct paise values
    const { rows } = await pool.query("SELECT sku, cost_paise, price_paise, stock FROM products ORDER BY sku");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ sku: "SKU-A", cost_paise: 10000, price_paise: 19950, stock: 20 });
    expect(rows[1]).toMatchObject({ sku: "SKU-B", cost_paise: 5000, price_paise: 9900, stock: 10 });

    // Opening stock movements were logged for both
    const { rows: movs } = await pool.query("SELECT reason, delta FROM stock_movements ORDER BY id");
    expect(movs).toHaveLength(2);
    expect(movs.every((m) => m.reason === "opening")).toBe(true);
    expect(movs.map((m) => m.delta).sort((a, b) => a - b)).toEqual([10, 20]);
  });

  it("re-importing the same file updates (not duplicates) existing products by SKU", async () => {
    // First import
    await upload(adminToken, csvBuf(["SKU-A,Old Name,Tools,100,199.50,20,5"]), "products.csv");

    // Re-import with updated price, name and stock
    const r = await upload(adminToken, csvBuf(["SKU-A,New Name,Tools,110,220,25,5"]), "products.csv");
    expect(r.status).toBe(200);
    expect(r.body.created).toBe(0);
    expect(r.body.updated).toBe(1);
    expect(r.body.errors).toHaveLength(0);

    // Product was updated, not duplicated
    const { rows } = await pool.query("SELECT name, cost_paise, price_paise, stock FROM products");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "New Name", cost_paise: 11000, price_paise: 22000, stock: 25 });

    // A reconciliation movement was logged (delta = 25 - 20 = +5)
    const { rows: movs } = await pool.query("SELECT reason, delta FROM stock_movements ORDER BY id");
    expect(movs).toHaveLength(2); // opening(20) + import(+5)
    expect(movs[1]).toMatchObject({ reason: "import", delta: 5 });
  });

  it("reports per-row errors but still imports valid rows", async () => {
    const csv = csvBuf([
      "SKU-GOOD,Good Product,Tools,100,200,10,3",
      ",Bad Product,Tools,100,200,10,3",   // missing SKU -> Zod error
      "SKU-GOOD2,Another Good,Tools,50,80,5,2",
    ]);
    const r = await upload(adminToken, csv, "products.csv");
    expect(r.status).toBe(200);
    expect(r.body.created).toBe(2);
    expect(r.body.updated).toBe(0);
    expect(r.body.errors).toHaveLength(1);
    expect(r.body.errors[0].row).toBe(3); // header=row1, row2=SKU-GOOD, row3=bad, row4=SKU-GOOD2
    expect(r.body.errors[0].message).toMatch(/sku/i);

    const { rows } = await pool.query("SELECT sku FROM products ORDER BY sku");
    expect(rows.map((x) => x.sku)).toEqual(["SKU-GOOD", "SKU-GOOD2"]);
  });

  it("re-importing same stock value does not log a redundant movement", async () => {
    const csv = csvBuf(["SKU-A,Widget,Tools,100,200,10,3"]);
    await upload(adminToken, csv, "products.csv");
    // Re-import with same stock value
    await upload(adminToken, csv, "products.csv");

    // Should still be only 1 movement (the original opening)
    const { rows: movs } = await pool.query("SELECT reason FROM stock_movements");
    expect(movs).toHaveLength(1);
    expect(movs[0].reason).toBe("opening");
  });

  it("import is tenant-scoped: another shop cannot see imported products", async () => {
    const shopB = await makeShop("other");

    const csv = csvBuf(["SKU-ISOLATED,Isolated,Tools,10,20,5,2"]);
    await upload(adminToken, csv, "products.csv");

    // Shop B admin sees no products
    const r = await shopB.admin.get("/api/products");
    expect(r.body).toHaveLength(0);
  });
});
