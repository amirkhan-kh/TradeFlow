import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { idParam, notFound, pageOf, parse } from "../../core/http.js";
import * as repo from "./repository.js";
import * as service from "./service.js";

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  kind: z.enum(["product", "discount"]),
  product_id: z.coerce.number().int().positive(),
  min_qty: z.coerce.number().int().positive().max(100000),
  bonus_product_id: z.coerce.number().int().positive().nullish(),
  bonus_qty: z.coerce.number().int().positive().max(100000).nullish(),
  discount_pct: z.coerce.number().positive().max(50).nullish(),
  active: z.boolean().default(true),
});

const matchQuery = z.object({
  product_id: z.coerce.number().int().positive(),
  qty: z.coerce.number().int().positive().max(100000),
});

export const bonusesRouter = Router();

bonusesRouter.get("/match", async (req, res) => {
  const q = matchQuery.parse(req.query);
  res.json({ items: await repo.match(q.product_id, q.qty) });
});

bonusesRouter.get("/", async (req, res) => {
  const active = req.query.active === "true" ? true : req.query.active === "false" ? false : undefined;
  res.json(await repo.list({ ...pageOf(req), active }));
});

bonusesRouter.get("/:id", async (req, res) => {
  const item = await repo.get(idParam(req));
  if (!item) throw notFound("Bonus topilmadi");
  res.json(item);
});

bonusesRouter.post("/", allow("manager"), async (req, res) => {
  res.status(201).json(await service.create(parse(schema, req.body)));
});

bonusesRouter.patch("/:id", allow("manager"), async (req, res) => {
  res.json(await service.update(idParam(req), parse(schema, req.body)));
});
