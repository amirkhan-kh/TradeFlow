import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { HttpError, idParam, pageOf, parse } from "../../core/http.js";
import * as repo from "./repository.js";
import * as service from "./service.js";

const planSchema = z.object({
  agent_id: z.coerce.number().int().positive(),
  planned_at: z.iso.date(),
  client_ids: z.array(z.coerce.number().int().positive()).min(1, "Kamida bitta mijoz tanlang").max(100),
});

const coord = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v === undefined || v === null ? null : v),
    z.coerce.number({ error: `${label} noto'g'ri` }).min(min, `${label} ${min}…${max}`).max(max, `${label} ${min}…${max}`).nullable(),
  );

const patchSchema = z.object({
  action: z.enum(["checkin", "complete", "skip", "fail"]),
  outcome: z.string().trim().max(500).optional(),
  refusal_reason_id: z.coerce.number().int().positive().nullish(),
  lat: coord(-90, 90, "Kenglik"),
  lng: coord(-180, 180, "Uzunlik"),
});

function intQuery(raw: unknown, label: string) {
  if (raw == null || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new HttpError(422, `${label} noto'g'ri`);
  return n;
}

export const visitsRouter = Router();

visitsRouter.get("/", async (req, res) => {
  const actor = req.user!;
  let agent_id = intQuery(req.query.agent_id, "agent_id");
  if (actor.role === "agent") agent_id = actor.id;
  const territory_id = intQuery(req.query.territory_id, "territory_id");
  const date = typeof req.query.date === "string" && req.query.date ? req.query.date : undefined;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(422, "Sana noto'g'ri");
  res.json(await repo.list({ ...pageOf(req), agent_id, date, territory_id }));
});

visitsRouter.post("/", allow("manager", "agent"), async (req, res) => {
  const input = parse(planSchema, req.body);
  const actor = req.user!;
  const agent_id = actor.role === "agent" ? actor.id : input.agent_id;
  res.status(201).json(await service.plan({ ...input, agent_id }, actor));
});

visitsRouter.patch("/:id", allow("manager", "agent"), async (req, res) => {
  const input = parse(patchSchema, req.body);
  res.json(await service.apply(idParam(req), input, req.user!));
});
