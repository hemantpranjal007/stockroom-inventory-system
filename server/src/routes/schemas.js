import { z } from "zod";

const int = z.coerce.number().int();
const paise = int.min(0).max(100_000_000_00); // up to Rs. 1 crore per unit
const idParam = z.object({ id: int.positive() });

export const S = {
  idParam,
  login: z.object({
    username: z.string().trim().min(1),
    password: z.string().min(1),
    shopId: z.coerce.number().int().positive().optional(),
  }),
  signup: z.object({
    username: z.string().trim().min(3).max(32).regex(/^[a-z0-9_.-]+$/i, "letters, digits, _ . - only"),
    password: z.string().min(8, "at least 8 characters").max(72, "at most 72 characters"),
    shopName: z.string().trim().min(2).max(60).optional(),
    inviteCode: z.string().trim().min(6).max(16).optional(),
  }),
  createUser: z.object({
    username: z.string().trim().min(3).max(32).regex(/^[a-z0-9_.-]+$/i, "letters, digits, _ . - only"),
    password: z.string().min(8).max(128),
    role: z.enum(["admin", "staff"]),
  }),
  productCreate: z.object({
    sku: z.string().trim().min(1).max(40),
    name: z.string().trim().min(1).max(120),
    category: z.string().trim().min(1).max(60).default("General"),
    cost_paise: paise,
    price_paise: paise,
    stock: int.min(0).max(1_000_000).default(0),
    reorder_level: int.min(0).max(1_000_000).default(5),
  }),
  productUpdate: z.object({
    name: z.string().trim().min(1).max(120),
    category: z.string().trim().min(1).max(60),
    cost_paise: paise,
    price_paise: paise,
    reorder_level: int.min(0).max(1_000_000),
  }),
  productSearch: z.object({ q: z.string().trim().max(80).default("") }),
  stockAdjust: z.object({
    delta: int.refine((n) => n !== 0, "delta must be non-zero").refine((n) => Math.abs(n) <= 1_000_000),
    reason: z.string().trim().max(80).optional(),
  }),
  saleCreate: z.object({
    customer: z.string().trim().max(80).optional(),
    items: z.array(z.object({ product_id: int.positive(), qty: int.positive().max(100_000) })).min(1).max(200),
    idempotencyKey: z.string().trim().min(8).max(80).optional(),
  }),
  saleList: z.object({
    limit: int.min(1).max(100).default(25),
    before: int.positive().optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }),
  dashboard: z.object({ days: int.min(1).max(90).default(14) }),
  // One row from a CSV/XLSX product import. cost and price arrive as rupees (decimal string or number)
  // and are converted to integer paise by the import service before hitting the DB.
  importRow: z.object({
    sku: z.string().trim().min(1).max(40),
    name: z.string().trim().min(1).max(120),
    category: z.string().trim().min(1).max(60).default("General"),
    cost: z.coerce.number().finite().min(0),
    price: z.coerce.number().finite().min(0),
    stock: z.coerce.number().int().min(0).max(1_000_000).default(0),
    reorder_level: z.coerce.number().int().min(0).max(1_000_000).default(5),
  }),
};
