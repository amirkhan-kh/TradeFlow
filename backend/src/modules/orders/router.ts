import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { HttpError, idParam, notFound, pageOf, parse } from "../../core/http.js";
import { langOf, translate } from "../../core/i18n.js";
import * as statuses from "./import.js";
import * as repo from "./repository.js";
import * as service from "./service.js";

function territoryOf(req: { query: Record<string, unknown> }) {
  if (req.query.territory_id == null || req.query.territory_id === "") return undefined;
  const n = Number(req.query.territory_id);
  if (!Number.isInteger(n) || n < 1) throw new HttpError(422, "territory_id noto'g'ri");
  return n;
}

const ORDER_TYPES = ["sale", "shelf_return", "exchange"] as const;

function typeOf(req: { query: { type?: unknown } }) {
  const value = req.query.type;
  if (value == null || value === "") return undefined;
  if (typeof value !== "string" || !(ORDER_TYPES as readonly string[]).includes(value)) {
    throw new HttpError(422, "Buyurtma turi noto'g'ri");
  }
  return value as (typeof ORDER_TYPES)[number];
}

const createSchema = z.object({
  client_id: z.coerce.number().int().positive(),
  warehouse_id: z.coerce.number().int().positive(),
  agent_id: z.coerce.number().int().positive().nullish(),
  discount_pct: z.coerce.number().min(0).max(50).default(0),
  note: z.string().trim().max(500).optional(),
  type: z.enum(ORDER_TYPES).default("sale"),
  return_reason_id: z.coerce.number().int().positive().nullish(),
  items: z
    .array(
      z.object({
        product_id: z.coerce.number().int().positive(),
        quantity: z.coerce.number().int().positive(),
        line_kind: z.enum(["sale", "return", "replace"]).optional(),
      }),
    )
    .min(1, "Kamida bitta tovar qo'shing"),
});

const statusSchema = z.object({
  status: z.enum(["confirmed", "shipped", "delivered", "cancelled", "returned"]),
  courier_id: z.coerce.number().int().positive().nullish(),
  vehicle: z.string().trim().max(40).optional(),
});

export const ordersRouter = Router();

ordersRouter.get("/", async (req, res) => {
  res.json(await repo.list({ ...pageOf(req), territory_id: territoryOf(req), type: typeOf(req) }));
});

ordersRouter.get("/:id", async (req, res) => {
  const order = await repo.get(idParam(req));
  if (!order) throw notFound("Buyurtma topilmadi");
  res.json(order);
});

ordersRouter.post("/", allow("manager", "agent"), async (req, res) => {
  res.status(201).json(await service.create(parse(createSchema, req.body), req.user!.id));
});

const importSchema = z.object({
  csv: z.string().trim().min(1, "CSV bo'sh").max(100_000),
  commit: z.boolean().default(false),
});

ordersRouter.post("/import", allow("admin"), async (req, res) => {
  const body = parse(importSchema, req.body);
  const lang = langOf(req);
  const { steps, ...preview } = await statuses.previewImport(body.csv, lang);
  if (!body.commit) {
    res.json({ ...preview, committed: false });
    return;
  }
  if (preview.failed > 0) {
    res.status(422).json({ error: translate(lang, "Importda xato qator bor"), ...preview, committed: false });
    return;
  }
  await statuses.commitImport(steps, req.user!.id);
  res.json({ ...preview, committed: true });
});

ordersRouter.post("/:id/status", allow("manager", "courier"), async (req, res) => {
  res.json(await service.changeStatus(idParam(req), parse(statusSchema, req.body), req.user!.id));
});
