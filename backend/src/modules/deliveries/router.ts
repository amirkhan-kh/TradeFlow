import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { HttpError, idParam, pageOf, parse } from "../../core/http.js";
import * as repo from "./repository.js";
import * as service from "./service.js";

function territoryOf(req: { query: Record<string, unknown> }) {
  if (req.query.territory_id == null || req.query.territory_id === "") return undefined;
  const n = Number(req.query.territory_id);
  if (!Number.isInteger(n) || n < 1) throw new HttpError(422, "territory_id noto'g'ri");
  return n;
}

const schema = z.object({
  courier_id: z.coerce.number().int().positive().nullish(),
  vehicle: z.string().trim().max(40).optional(),
  status: z.enum(["pending", "on_route", "delivered", "failed"]).optional(),
  note: z.string().trim().max(500).optional(),
  scheduled_at: z.iso.date().optional(),
  restock: z.boolean().optional(),
  client_request_id: z.string().trim().min(8).max(64).nullish(),
});

export const deliveriesRouter = Router();

deliveriesRouter.get("/", async (req, res) => {
  res.json(await repo.list({ ...pageOf(req), territory_id: territoryOf(req) }));
});

deliveriesRouter.patch("/:id", allow("manager", "courier"), async (req, res) => {
  const id = idParam(req);
  const input = parse(schema, req.body);
  const { delivery } = await service.patch(id, input, req.user!.id);
  res.json(delivery);
});
