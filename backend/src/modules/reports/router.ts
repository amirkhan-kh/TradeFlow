import { Router } from "express";
import { z } from "zod";
import { HttpError, parse } from "../../core/http.js";
import { langOf } from "../../core/i18n.js";
import * as pivot from "./pivot.js";
import * as repo from "./repository.js";

function isoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1]) && date.getUTCMonth() + 1 === Number(match[2]) && date.getUTCDate() === Number(match[3]);
}

function rangeOf(req: { query: Record<string, unknown> }) {
  const from = req.query.from;
  const to = req.query.to;
  if (typeof from !== "string" || from === "" || typeof to !== "string" || to === "") throw new HttpError(422, "Sana kerak");
  if (!isoDate(from) || !isoDate(to)) throw new HttpError(422, "Sana noto'g'ri");
  if (from > to) throw new HttpError(422, "Boshlang'ich sana tugash sanasidan keyin");
  return { from, to };
}

function sendCsv(res: { setHeader: (name: string, value: string) => void; send: (body: string) => void }, filename: string, body: string) {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(body);
}

const pivotSchema = z.object({
  dataset: z.string().trim().min(1),
  row: z.string().trim().min(1),
  col: z.string().trim().optional(),
  value: z.string().trim().min(1),
  format: z.enum(["csv"]).optional(),
});

const formatSchema = z.object({ format: z.enum(["csv"]).optional() });
const partSchema = z.object({ part: z.enum(["territories", "categories", "channels"]).default("territories") });

export const reportsRouter = Router();

reportsRouter.get("/pivot/datasets", (_req, res) => {
  res.json(pivot.catalog());
});

reportsRouter.get("/pivot", async (req, res) => {
  const range = rangeOf(req);
  const query = parse(pivotSchema, req.query);
  const input = { ...query, ...range, col: query.col || undefined };
  if (query.format === "csv") {
    sendCsv(res, `pivot-${query.dataset}-${range.from}-${range.to}.csv`, await pivot.pivotCsv(input));
    return;
  }
  res.json(await pivot.pivot(input));
});

reportsRouter.get("/debts", async (req, res) => {
  const query = parse(formatSchema, req.query);
  if (query.format === "csv") {
    sendCsv(res, "debts-territory.csv", await repo.debtsCsv(langOf(req)));
    return;
  }
  res.json(await repo.debts());
});

reportsRouter.get("/sales", async (req, res) => {
  const range = rangeOf(req);
  const query = parse(formatSchema.merge(partSchema), req.query);
  if (query.format === "csv") {
    sendCsv(res, `sales-${query.part}-${range.from}-${range.to}.csv`, await repo.salesCsv(range.from, range.to, query.part, langOf(req)));
    return;
  }
  res.json(await repo.sales(range.from, range.to));
});
