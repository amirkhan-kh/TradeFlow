import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { HttpError, idParam, pageOf, parse } from "../../core/http.js";
import * as repo from "./repository.js";
import * as service from "./service.js";

const blank = (v: unknown) => (v == null || v === "" ? undefined : v);

function isoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.getUTCFullYear() === Number(match[1]) && date.getUTCMonth() + 1 === Number(match[2]) && date.getUTCDate() === Number(match[3]);
}

const lineSchema = z.object({
  product_id: z.coerce.number().int().positive(),
  qty: z.coerce.number().int().min(-1_000_000).max(1_000_000),
  lot_code: z.preprocess(blank, z.string().trim().min(1).max(40).optional()),
  expires_at: z.preprocess(blank, z.string().refine(isoDate, "Sana noto'g'ri").optional()),
});

const TYPES = ["receipt", "writeoff", "adjustment", "supplier_return"] as const;

const createSchema = z.object({
  type: z.enum(TYPES),
  warehouse_id: z.coerce.number().int().positive(),
  supplier_id: z.preprocess(
    (v) => (v == null || v === "" ? undefined : v),
    z.coerce.number().int().positive().optional(),
  ),
  note: z.string().trim().max(500).nullish(),
  lines: z.array(lineSchema).max(200).optional(),
});

const noteSchema = z.object({
  note: z.string().trim().max(500).nullish(),
});

export const warehouseDocsRouter = Router();

warehouseDocsRouter.get("/", async (req, res) => {
  const type = typeof req.query.type === "string" && req.query.type ? req.query.type : undefined;
  if (type && !(TYPES as readonly string[]).includes(type)) throw new HttpError(422, "Hujjat turi noto'g'ri");
  const status = typeof req.query.status === "string" && req.query.status ? req.query.status : undefined;
  if (status && !["draft", "confirmed", "cancelled"].includes(status)) throw new HttpError(422, "Holat noto'g'ri");
  let supplier_id: number | undefined;
  if (req.query.supplier_id != null && req.query.supplier_id !== "") {
    supplier_id = Number(req.query.supplier_id);
    if (!Number.isInteger(supplier_id) || supplier_id < 1) throw new HttpError(422, "Yetkazuvchi noto'g'ri");
  }
  res.json(await repo.list({ ...pageOf(req), type, status, supplier_id }));
});

warehouseDocsRouter.get("/:id", async (req, res) => {
  res.json(await service.getDetail(idParam(req)));
});

warehouseDocsRouter.post("/", allow("manager"), async (req, res) => {
  res.status(201).json(await service.create(parse(createSchema, req.body), req.user!.id));
});

warehouseDocsRouter.patch("/:id", allow("manager"), async (req, res) => {
  const input = parse(noteSchema, req.body);
  res.json(await service.patchNote(idParam(req), input.note ?? null));
});

warehouseDocsRouter.post("/:id/lines", allow("manager"), async (req, res) => {
  res.status(201).json(await service.addLine(idParam(req), parse(lineSchema, req.body)));
});

warehouseDocsRouter.delete("/:id/lines/:lineId", allow("manager"), async (req, res) => {
  const lineId = Number(req.params.lineId);
  if (!Number.isInteger(lineId) || lineId < 1) throw new HttpError(422, "Qator noto'g'ri");
  res.json(await service.removeLine(idParam(req), lineId));
});

warehouseDocsRouter.post("/:id/confirm", allow("manager"), async (req, res) => {
  res.json(await service.confirm(idParam(req), req.user!.id));
});

warehouseDocsRouter.post("/:id/cancel", allow("manager"), async (req, res) => {
  res.json(await service.cancel(idParam(req)));
});
