import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { HttpError, idParam, notFound, pageOf, parse } from "../../core/http.js";
import * as repo from "./repository.js";

const coord = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v === undefined || v === null ? null : v),
    z.coerce.number({ error: `${label} noto'g'ri` }).min(min, `${label} ${min}…${max}`).max(max, `${label} ${min}…${max}`).nullable(),
  );

const schema = z.object({
  code: z.string().trim().min(2).max(20),
  name: z.string().trim().min(2),
  city: z.string().trim().min(2),
  address: z.string().trim().optional(),
  capacity: z.coerce.number().int().min(0).default(0),
  manager_name: z.string().trim().optional(),
  active: z.boolean().default(true),
  lat: coord(-90, 90, "Kenglik"),
  lng: coord(-180, 180, "Uzunlik"),
});

function withCoords(input: z.infer<typeof schema>) {
  const lat = input.lat ?? null;
  const lng = input.lng ?? null;
  if ((lat == null) !== (lng == null)) throw new HttpError(422, "Kenglik va uzunlik juft bo'lishi kerak");
  return { ...input, lat, lng };
}

export const warehousesRouter = Router();

warehousesRouter.get("/", async (req, res) => {
  res.json(await repo.list({ ...pageOf(req), active: req.query.active === "true" ? true : undefined }));
});

warehousesRouter.get("/:id", async (req, res) => {
  const item = await repo.get(idParam(req));
  if (!item) throw notFound("Ombor topilmadi");
  res.json(item);
});

warehousesRouter.post("/", allow("manager"), async (req, res) => {
  res.status(201).json(await repo.insert(withCoords(parse(schema, req.body))));
});

warehousesRouter.put("/:id", allow("manager"), async (req, res) => {
  const item = await repo.update(idParam(req), withCoords(parse(schema, req.body)));
  if (!item) throw notFound("Ombor topilmadi");
  res.json(item);
});
