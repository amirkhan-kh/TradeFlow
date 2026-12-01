import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { idParam, notFound, pageOf, parse } from "../../core/http.js";
import * as repo from "./repository.js";
import * as service from "./service.js";

const INN = /^(\d{9}|\d{14})$/;

const empty = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);

const schema = z.object({
  name: z.string().trim().min(2).max(160),
  phone: z.preprocess(empty, z.string().trim().max(30).nullable().optional()),
  inn: z.preprocess(empty, z.string().trim().regex(INN, "INN 9 yoki 14 ta raqam").nullable().optional()),
  address: z.preprocess(empty, z.string().trim().max(300).nullable().optional()),
  note: z.preprocess(empty, z.string().trim().max(500).nullable().optional()),
  active: z.boolean().optional(),
});

export const suppliersRouter = Router();

suppliersRouter.get("/", async (req, res) => {
  const active = req.query.active === "true" ? true : req.query.active === "false" ? false : undefined;
  res.json(await repo.list({ ...pageOf(req), active }));
});

suppliersRouter.get("/payments", async (req, res) => {
  res.json(await repo.listPayments(pageOf(req)));
});

suppliersRouter.get("/:id", async (req, res) => {
  const id = idParam(req);
  const row = await repo.get(id);
  if (!row) throw notFound("Yetkazuvchi topilmadi");
  res.json({ ...row, ledger: await repo.ledger(id) });
});

const paySchema = z.object({
  amount: z.coerce.number().positive(),
  method: z.enum(["cash", "card", "transfer"]),
  note: z.string().trim().max(500).optional(),
});

suppliersRouter.post("/:id/payments", allow("manager"), async (req, res) => {
  const body = parse(paySchema, req.body);
  res.status(201).json(await service.pay({ ...body, supplier_id: idParam(req) }, req.user!.id));
});

suppliersRouter.post("/", allow("manager"), async (req, res) => {
  res.status(201).json(await repo.insert(parse(schema, req.body)));
});

suppliersRouter.patch("/:id", allow("manager"), async (req, res) => {
  const row = await repo.update(idParam(req), parse(schema, req.body));
  if (!row) throw notFound("Yetkazuvchi topilmadi");
  res.json(row);
});
