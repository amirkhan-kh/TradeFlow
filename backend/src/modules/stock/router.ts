import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { HttpError, pageOf, parse } from "../../core/http.js";
import { langOf } from "../../core/i18n.js";
import { listAsOf, listLots } from "./lots.js";
import { listMaterial, listValue, materialCsv, valueCsv } from "./reports.js";
import * as repo from "./repository.js";
import * as service from "./service.js";

const blank = (v: unknown) => (v == null || v === "" ? undefined : v);

function isoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1]) && date.getUTCMonth() + 1 === Number(match[2]) && date.getUTCDate() === Number(match[3]);
}

const lotCode = z.preprocess(blank, z.string().trim().min(1).max(40).optional());
const expiresAt = z.preprocess(
  blank,
  z.string().refine(isoDate, "Sana noto'g'ri").optional(),
);

const moveSchema = z.object({
  type: z.enum(["in", "out", "transfer"]),
  warehouse_id: z.coerce.number().int().positive(),
  to_warehouse_id: z.coerce.number().int().positive().optional(),
  product_id: z.coerce.number().int().positive(),
  quantity: z.coerce.number().int().positive(),
  note: z.string().trim().max(500).optional(),
  idempotency_key: z.string().max(80).optional(),
  lot_code: lotCode,
  expires_at: expiresAt,
});

const filter = z.object({
  warehouse_id: z.coerce.number().int().positive().optional(),
  low: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export const stockRouter = Router();

stockRouter.get("/", async (req, res) => {
  res.json(await repo.listStock({ ...pageOf(req), ...parse(filter, req.query) }));
});

stockRouter.get("/movements", async (req, res) => {
  res.json(await repo.listMovements({ ...pageOf(req), ...parse(filter, req.query) }));
});

stockRouter.get("/lots", async (req, res) => {
  const query = parse(
    filter.extend({ product_id: z.coerce.number().int().positive().optional() }),
    req.query,
  );
  res.json(await listLots({ ...pageOf(req), warehouse_id: query.warehouse_id, product_id: query.product_id }));
});

stockRouter.get("/as-of", async (req, res) => {
  const raw = req.query.date;
  if (typeof raw !== "string" || raw === "") throw new HttpError(422, "Sana kerak");
  if (!isoDate(raw)) throw new HttpError(422, "Sana noto'g'ri");
  const query = parse(filter, req.query);
  res.json(await listAsOf({ ...pageOf(req), date: raw, warehouse_id: query.warehouse_id }));
});

const reportFilter = z.object({
  warehouse_id: z.coerce.number().int().positive().optional(),
  format: z.enum(["csv"]).optional(),
});

function reportRange(req: { query: Record<string, unknown> }) {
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

stockRouter.get("/reports/material", async (req, res) => {
  const range = reportRange(req);
  const query = parse(reportFilter, req.query);
  const filter = { ...range, warehouse_id: query.warehouse_id, q: pageOf(req).q };
  if (query.format === "csv") {
    sendCsv(res, `material-${range.from}-${range.to}.csv`, await materialCsv(filter, langOf(req)));
    return;
  }
  res.json(await listMaterial({ ...pageOf(req), ...filter }));
});

stockRouter.get("/reports/value", async (req, res) => {
  const query = parse(reportFilter, req.query);
  const filter = { warehouse_id: query.warehouse_id, q: pageOf(req).q };
  if (query.format === "csv") {
    sendCsv(res, "stock-value.csv", await valueCsv(filter, langOf(req)));
    return;
  }
  res.json(await listValue({ ...pageOf(req), ...filter }));
});

stockRouter.post("/movements", allow("manager"), async (req, res) => {
  res.status(201).json(await service.move(parse(moveSchema, req.body), req.user!.id));
});
