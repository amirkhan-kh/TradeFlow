import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { pool } from "../../core/db.js";
import { conflict, HttpError, idParam, notFound, pageOf, parse } from "../../core/http.js";
import * as repo from "./repository.js";

const schema = z.object({
  name: z.string().trim().min(2).max(80),
  active: z.boolean().default(true),
});

const itemSchema = z.object({
  product_id: z.coerce.number().int().positive(),
  price: z.coerce.number().min(0),
});

function listIdOf(raw: unknown) {
  if (raw == null || raw === "") return null;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) throw new HttpError(422, "price_list_id noto'g'ri");
  return id;
}

function productIdsOf(raw: unknown) {
  const text = String(raw ?? "").trim();
  if (!text) return [];
  const ids = text.split(",").map((part) => Number(part.trim()));
  if (ids.length > 50 || ids.some((id) => !Number.isInteger(id) || id < 1)) throw new HttpError(422, "product_ids noto'g'ri");
  return ids;
}

const round = (n: number) => Math.round(n * 100) / 100;

async function requireList(id: number) {
  const row = await repo.get(id);
  if (!row) throw notFound("Narx turi topilmadi");
  return row;
}

export const priceListsRouter = Router();

priceListsRouter.get("/quote", async (req, res) => {
  const listId = listIdOf(req.query.list_id);
  if (listId && !(await repo.get(listId))) throw new HttpError(422, "Narx turi topilmadi");
  const ids = productIdsOf(req.query.product_ids);
  const prices = await repo.resolvePrices(pool, ids, listId);
  res.json({ items: [...prices].map(([product_id, price]) => ({ product_id, price })) });
});

priceListsRouter.get("/product/:productId", async (req, res) => {
  const productId = z.coerce.number().int().positive().parse(req.params.productId);
  res.json({ items: await repo.forProduct(productId) });
});

priceListsRouter.get("/", async (req, res) => {
  const active = req.query.active === "true" ? true : req.query.active === "false" ? false : undefined;
  res.json(await repo.list({ ...pageOf(req), active }));
});

priceListsRouter.post("/", allow(), async (req, res) => {
  try {
    res.status(201).json(await repo.insert(parse(schema, req.body)));
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw conflict("Bunday narx turi allaqachon mavjud");
    throw err;
  }
});

priceListsRouter.get("/:id", async (req, res) => {
  const row = await requireList(idParam(req));
  res.json({ ...row, items: await repo.items(row.id) });
});

priceListsRouter.patch("/:id", allow(), async (req, res) => {
  const id = idParam(req);
  const before = await requireList(id);
  try {
    const item = await repo.update(id, parse(schema, { name: before.name, active: before.active, ...req.body }));
    if (!item) throw notFound("Narx turi topilmadi");
    res.json(item);
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw conflict("Bunday narx turi allaqachon mavjud");
    throw err;
  }
});

priceListsRouter.put("/:id/items", allow(), async (req, res) => {
  const id = idParam(req);
  await requireList(id);
  const body = parse(itemSchema, req.body);
  const row = await repo.upsertItem(id, body.product_id, round(body.price));
  if (!row) throw new HttpError(422, "Tovar topilmadi");
  res.json(row);
});

priceListsRouter.delete("/:id/items/:productId", allow(), async (req, res) => {
  const id = idParam(req);
  await requireList(id);
  const productId = z.coerce.number().int().positive().parse(req.params.productId);
  if (!(await repo.removeItem(id, productId))) throw notFound("Narx topilmadi");
  res.status(204).end();
});
