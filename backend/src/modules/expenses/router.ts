import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { HttpError, idParam, notFound, pageOf, parse } from "../../core/http.js";
import { CATEGORIES } from "./repository.js";
import * as repo from "./repository.js";

function isoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1]) && date.getUTCMonth() + 1 === Number(match[2]) && date.getUTCDate() === Number(match[3]);
}

function rangeOf(req: { query: Record<string, unknown> }, required: boolean) {
  const from = req.query.from;
  const to = req.query.to;
  const empty = from == null || from === "" || to == null || to === "";
  if (empty) {
    if (required) throw new HttpError(422, "Sana kerak");
    return { from: undefined, to: undefined };
  }
  if (typeof from !== "string" || typeof to !== "string" || !isoDate(from) || !isoDate(to)) throw new HttpError(422, "Sana noto'g'ri");
  if (from > to) throw new HttpError(422, "Boshlang'ich sana tugash sanasidan keyin");
  return { from, to };
}

const createSchema = z.object({
  spent_on: z.string().trim(),
  category: z.enum(CATEGORIES),
  amount: z.coerce.number().positive(),
  note: z.string().trim().max(500).optional(),
});

export const expensesRouter = Router();

expensesRouter.get("/", async (req, res) => {
  const range = rangeOf(req, false);
  const category = typeof req.query.category === "string" && req.query.category ? req.query.category : undefined;
  if (category && !(CATEGORIES as readonly string[]).includes(category)) throw new HttpError(422, "Xarajat turi noto'g'ri");
  res.json(await repo.list({ ...pageOf(req), ...range, category: category as (typeof CATEGORIES)[number] | undefined }));
});

expensesRouter.get("/pnl", async (req, res) => {
  const range = rangeOf(req, true);
  res.json(await repo.pnl(range.from!, range.to!));
});

expensesRouter.post("/", allow("manager"), async (req, res) => {
  const body = parse(createSchema, req.body);
  if (!isoDate(body.spent_on)) throw new HttpError(422, "Sana noto'g'ri");
  const amount = Math.round(body.amount * 100) / 100;
  if (!(amount > 0)) throw new HttpError(422, "Summa musbat bo'lishi kerak");
  res.status(201).json(await repo.insert({ ...body, amount, user_id: req.user!.id }));
});

expensesRouter.delete("/:id", allow("manager"), async (req, res) => {
  if (!(await repo.remove(idParam(req)))) throw notFound("Xarajat topilmadi");
  res.status(204).end();
});
