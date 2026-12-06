import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { HttpError, notFound, pageOf, parse } from "../../core/http.js";
import * as repo from "./repository.js";
import * as service from "./service.js";
import type { EntryKind } from "./repository.js";

const KINDS = ["in", "out"] as const;

function isoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1]) && date.getUTCMonth() + 1 === Number(match[2]) && date.getUTCDate() === Number(match[3]);
}

const schema = z.object({
  user_id: z.coerce.number().int().positive(),
  kind: z.enum(KINDS),
  amount: z.coerce.number().positive().max(1e12),
  note: z.string().trim().max(300).nullish().or(z.literal("")),
  occurred_on: z.string().trim(),
});

function mine(role: string, id: number) {
  return role === "agent" || role === "courier" ? id : undefined;
}

function blank(value: string | null | undefined) {
  const text = value?.trim() ?? "";
  return text ? text : null;
}

export const employeeBalancesRouter = Router();

employeeBalancesRouter.get("/", async (req, res) => {
  const only = mine(req.user!.role, req.user!.id);
  res.json(await repo.summary({ ...pageOf(req), user_id: only }));
});

employeeBalancesRouter.get("/ledger", async (req, res) => {
  const userId = z.coerce.number().int().positive().parse(req.query.user_id);
  const only = mine(req.user!.role, req.user!.id);
  if (only && userId !== only) throw notFound("Xodim topilmadi");
  res.json(await service.ledger(userId, pageOf(req)));
});

employeeBalancesRouter.post("/", allow("manager"), async (req, res) => {
  const body = parse(schema, req.body);
  if (!body.occurred_on) throw new HttpError(422, "Sana kerak");
  if (!isoDate(body.occurred_on)) throw new HttpError(422, "Sana noto'g'ri");
  const amount = Math.round(body.amount * 100) / 100;
  if (!(amount > 0)) throw new HttpError(422, "Summa musbat bo'lishi kerak");
  const kind = body.kind as EntryKind;
  res.status(201).json(
    await service.record(
      { user_id: body.user_id, kind, amount, note: blank(body.note), occurred_on: body.occurred_on },
      req.user!.id,
    ),
  );
});
