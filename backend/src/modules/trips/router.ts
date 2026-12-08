import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { HttpError, idParam, pageOf, parse } from "../../core/http.js";
import * as repo from "./repository.js";
import * as service from "./service.js";

const createSchema = z.object({
  trip_date: z.iso.date(),
  courier_id: z.coerce.number().int().positive(),
  vehicle: z.string().trim().max(40).nullish(),
  warehouse_id: z.coerce.number().int().positive().nullish(),
  notes: z.string().trim().max(500).nullish(),
  delivery_ids: z.array(z.coerce.number().int().positive()).min(1).max(200),
});

const patchSchema = z.object({
  vehicle: z.string().trim().max(40).nullish(),
  warehouse_id: z.coerce.number().int().positive().nullish(),
  notes: z.string().trim().max(500).nullish(),
  status: z.enum(["cancelled"]).optional(),
});

const stopsSchema = z.object({
  delivery_ids: z.array(z.coerce.number().int().positive()).min(1).max(200),
});

const reorderSchema = z.object({
  stop_ids: z.array(z.coerce.number().int().positive()).min(1).max(200),
});

const completeSchema = z.object({
  result: z.enum(["done", "failed"]),
  note: z.string().trim().max(500).nullish(),
  restock: z.boolean().optional(),
  client_request_id: z.string().trim().min(8).max(64).nullish(),
});

function intQuery(raw: unknown, label: string) {
  if (raw == null || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new HttpError(422, `${label} noto'g'ri`);
  return n;
}

export const tripsRouter = Router();

tripsRouter.get("/", allow("manager", "courier"), async (req, res) => {
  const actor = req.user!;
  let courier_id = intQuery(req.query.courier_id, "courier_id");
  if (actor.role === "courier") courier_id = actor.id;
  const date = typeof req.query.date === "string" && req.query.date ? req.query.date : undefined;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(422, "Sana noto'g'ri");
  const status =
    typeof req.query.status === "string" && req.query.status
      ? z.enum(["draft", "on_route", "done", "cancelled"]).parse(req.query.status)
      : undefined;
  res.json(await repo.list({ ...pageOf(req), date, courier_id, status }));
});

tripsRouter.get("/:id", allow("manager", "courier"), async (req, res) => {
  const trip = await service.getDetail(idParam(req));
  if (req.user!.role === "courier" && trip.courier_id !== req.user!.id) {
    throw new HttpError(403, "Ruxsat yo'q");
  }
  res.json(trip);
});

tripsRouter.post("/", allow("manager"), async (req, res) => {
  res.status(201).json(await service.create(parse(createSchema, req.body)));
});

tripsRouter.patch("/:id", allow("manager"), async (req, res) => {
  res.json(await service.patchTrip(idParam(req), parse(patchSchema, req.body)));
});

tripsRouter.post("/:id/stops", allow("manager"), async (req, res) => {
  const input = parse(stopsSchema, req.body);
  res.status(201).json(await service.addStops(idParam(req), input.delivery_ids));
});

tripsRouter.delete("/:id/stops/:stopId", allow("manager"), async (req, res) => {
  const tripId = idParam(req);
  const stopId = Number(req.params.stopId);
  if (!Number.isInteger(stopId) || stopId < 1) throw new HttpError(422, "stopId noto'g'ri");
  res.json(await service.removeStop(tripId, stopId));
});

tripsRouter.patch("/:id/stops/reorder", allow("manager"), async (req, res) => {
  const input = parse(reorderSchema, req.body);
  res.json(await service.reorderStops(idParam(req), input.stop_ids));
});

tripsRouter.post("/:id/optimize", allow("manager"), async (req, res) => {
  res.json(await service.optimize(idParam(req)));
});

tripsRouter.post("/:id/start", allow("manager", "courier"), async (req, res) => {
  const id = idParam(req);
  if (req.user!.role === "courier") {
    const trip = await repo.get(id);
    if (!trip) throw new HttpError(404, "Reys topilmadi");
    if (trip.courier_id !== req.user!.id) throw new HttpError(403, "Ruxsat yo'q");
  }
  res.json(await service.start(id));
});

tripsRouter.post("/:id/stops/:stopId/complete", allow("manager", "courier"), async (req, res) => {
  const tripId = idParam(req);
  const stopId = Number(req.params.stopId);
  if (!Number.isInteger(stopId) || stopId < 1) throw new HttpError(422, "stopId noto'g'ri");
  if (req.user!.role === "courier") {
    const trip = await repo.get(tripId);
    if (!trip) throw new HttpError(404, "Reys topilmadi");
    if (trip.courier_id !== req.user!.id) throw new HttpError(403, "Ruxsat yo'q");
  }
  const input = parse(completeSchema, req.body);
  res.json(await service.completeStop(tripId, stopId, input, req.user!.id));
});
