import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { HttpError, notFound, pageOf, parse } from "../../core/http.js";
import * as repo from "./repository.js";
import * as service from "./service.js";
import type { AllocationKind } from "./repository.js";

const KINDS = ["give", "takeback"] as const;

function isoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1]) && date.getUTCMonth() + 1 === Number(match[2]) && date.getUTCDate() === Number(match[3]);
}

const schema = z.object({
  user_id: z.coerce.number().int().positive(),
  product_id: z.coerce.number().int().positive(),
  warehouse_id: z.coerce.number().int().positive(),
  kind: z.enum(KINDS),
  quantity: z.coerce.number().int().positive().max(1_000_000),
  note: z.string().trim().max(300).nullish().or(z.literal("")),
  occurred_on: z.string().trim(),
});

function mine(role: string, id: number) {
  return role === "agent" ? id : undefined;
}

function blank(value: string | null | undefined) {
  const text = value?.trim() ?? "";
  return text ? text : null;
}

export const agentAllocationsRouter = Router();

agentAllocationsRouter.get("/", async (req, res) => {
  const only = mine(req.user!.role, req.user!.id);
  res.json(await repo.summary({ ...pageOf(req), user_id: only }));
});

agentAllocationsRouter.get("/ledger", async (req, res) => {
  const userId = z.coerce.number().int().positive().parse(req.query.user_id);
  const only = mine(req.user!.role, req.user!.id);
  if (only && userId !== only) throw notFound("Xodim topilmadi");
  res.json(await service.ledger(userId, pageOf(req)));
});

agentAllocationsRouter.post("/", allow("manager"), async (req, res) => {
  const body = parse(schema, req.body);
  if (!body.occurred_on) throw new HttpError(422, "Sana kerak");
  if (!isoDate(body.occurred_on)) throw new HttpError(422, "Sana noto'g'ri");
  res.status(201).json(
    await service.record(
      {
        user_id: body.user_id,
        product_id: body.product_id,
        warehouse_id: body.warehouse_id,
        kind: body.kind as AllocationKind,
        quantity: body.quantity,
        note: blank(body.note),
        occurred_on: body.occurred_on,
      },
      req.user!.id,
    ),
  );
});
