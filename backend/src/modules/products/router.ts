import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { HttpError, idParam, notFound, pageOf, parse } from "../../core/http.js";
import { pool } from "../../core/db.js";
import { activeProductCategoryName, activeUnitName } from "../catalogs/repository.js";
import { get as priceList, resolvePrices } from "../price-lists/repository.js";
import * as repo from "./repository.js";

const schema = z.object({
  sku: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2),
  category: z.string().trim().min(2).optional(),
  category_id: z.coerce.number().int().positive().nullish(),
  unit: z.string().trim().min(1).max(120).default("dona"),
  weight_kg: z.coerce.number().min(0).default(0),
  price: z.coerce.number().min(0),
  cost: z.coerce.number().min(0).default(0),
  min_stock: z.coerce.number().int().min(0).default(0),
  expires_at: z.iso.date().nullish(),
  active: z.boolean().default(true),
  ikpu: z.string().trim().regex(/^\d{17}$/, "IKPU 17 ta raqam").optional().or(z.literal("").transform(() => undefined)),
  package_code: z.string().trim().max(20).optional(),
  vat_rate: z.coerce.number().min(0).max(100).default(12),
});

async function withCategory(input: z.infer<typeof schema>) {
  let category = input.category?.trim() || "";
  let category_id = input.category_id ?? null;
  if (category_id != null) {
    const name = await activeProductCategoryName(category_id);
    if (!name) throw new HttpError(422, "Kategoriya topilmadi yoki faol emas");
    category = name;
  }
  if (category.length < 2) throw new HttpError(422, "Kategoriya majburiy");
  return { ...input, category, category_id };
}

async function withUnit(input: z.infer<typeof schema>, previousUnit?: string) {
  const row = await withCategory(input);
  if (row.unit !== previousUnit && !(await activeUnitName(row.unit))) {
    throw new HttpError(422, "O'lchov birligi topilmadi yoki faol emas");
  }
  return row;
}

export const productsRouter = Router();

productsRouter.get("/", async (req, res) => {
  const raw = req.query.price_list_id;
  const listId = raw == null || raw === "" ? null : Number(raw);
  if (listId != null && (!Number.isInteger(listId) || listId < 1)) throw new HttpError(422, "price_list_id noto'g'ri");
  if (listId && !(await priceList(listId))) throw new HttpError(422, "Narx turi topilmadi");
  const page = await repo.list({ ...pageOf(req), active: req.query.active === "true" ? true : undefined });
  if (listId) {
    const prices = await resolvePrices(pool, page.items.map((item: { id: number }) => item.id), listId);
    for (const item of page.items as { id: number; price: number }[]) {
      const price = prices.get(item.id);
      if (price !== undefined) item.price = price;
    }
  }
  res.json(page);
});

productsRouter.get("/categories", async (_req, res) => {
  res.json({ items: await repo.categories() });
});

productsRouter.post("/", allow("manager"), async (req, res) => {
  res.status(201).json(await repo.insert(await withUnit(parse(schema, req.body))));
});

productsRouter.put("/:id", allow("manager"), async (req, res) => {
  const id = idParam(req);
  const before = await repo.get(id);
  if (!before) throw notFound("Tovar topilmadi");
  const item = await repo.update(id, await withUnit(parse(schema, req.body), before.unit));
  if (!item) throw notFound("Tovar topilmadi");
  res.json(item);
});
