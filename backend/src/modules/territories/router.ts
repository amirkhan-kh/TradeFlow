import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { conflict, HttpError, idParam, notFound, pageOf, parse } from "../../core/http.js";
import * as repo from "./repository.js";

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .max(20)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  parent_id: z.coerce.number().int().positive().nullish(),
  active: z.boolean().default(true),
});

async function assertParent(parentId: number | null | undefined, selfId?: number) {
  if (parentId == null) return;
  if (selfId != null && parentId === selfId) throw new HttpError(422, "Hudud o'zini ota qila olmaydi");
  const parent = await repo.get(parentId);
  if (!parent) throw new HttpError(422, "Ota hudud topilmadi");
  if (!parent.active) throw new HttpError(422, "Ota hudud faol emas");
}

export const territoriesRouter = Router();

territoriesRouter.get("/", async (req, res) => {
  const active = req.query.active === "true" ? true : req.query.active === "false" ? false : undefined;
  res.json(await repo.list({ ...pageOf(req), active }));
});

territoriesRouter.get("/:id", async (req, res) => {
  const item = await repo.get(idParam(req));
  if (!item) throw notFound("Hudud topilmadi");
  res.json(item);
});

territoriesRouter.post("/", allow("manager"), async (req, res) => {
  const input = parse(schema, req.body);
  await assertParent(input.parent_id);
  try {
    res.status(201).json(await repo.insert(input));
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw conflict("Bunday hudud kodi allaqachon mavjud");
    throw err;
  }
});

territoriesRouter.patch("/:id", allow("manager"), async (req, res) => {
  const id = idParam(req);
  const before = await repo.get(id);
  if (!before) throw notFound("Hudud topilmadi");
  const input = parse(schema, {
    name: before.name,
    code: before.code ?? undefined,
    parent_id: before.parent_id,
    active: before.active,
    ...req.body,
  });
  await assertParent(input.parent_id, id);
  try {
    const item = await repo.update(id, input);
    if (!item) throw notFound("Hudud topilmadi");
    res.json(item);
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw conflict("Bunday hudud kodi allaqachon mavjud");
    throw err;
  }
});
