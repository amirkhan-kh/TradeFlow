import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { conflict, HttpError, idParam, notFound, pageOf } from "../../core/http.js";
import * as repo from "./repository.js";

const kindSchema = z.enum(["order", "delivery", "visit"]);

const baseSchema = z.object({
  name: z.string().trim().min(2).max(120),
  active: z.boolean().default(true),
});

function catalogKey(raw: string) {
  if (!repo.isCatalogKey(raw)) throw new HttpError(404, "Katalog turi topilmadi");
  return raw;
}

export const catalogsRouter = Router();

catalogsRouter.get("/:type", async (req, res) => {
  const key = catalogKey(String(req.params.type));
  const active = req.query.active === "true" ? true : req.query.active === "false" ? false : undefined;
  const kind = typeof req.query.kind === "string" ? req.query.kind : undefined;
  if (kind && !kindSchema.safeParse(kind).success) throw new HttpError(422, "kind noto'g'ri");
  res.json(await repo.list(key, { ...pageOf(req), active, kind }));
});

catalogsRouter.get("/:type/:id", async (req, res) => {
  const key = catalogKey(String(req.params.type));
  const item = await repo.get(key, idParam(req));
  if (!item) throw notFound("Katalog yozuvi topilmadi");
  res.json(item);
});

const withKindSchema = baseSchema.extend({ kind: kindSchema });
const unitSchema = baseSchema.extend({ factor: z.coerce.number().int().positive().default(1) });

function assertDona(name: string, factor: number) {
  if (name === "dona" && factor !== 1) throw new HttpError(422, "dona nisbati 1 bo'lishi kerak");
}

catalogsRouter.post("/:type", allow("manager"), async (req, res) => {
  const key = catalogKey(String(req.params.type));
  const meta = repo.CATALOGS[key];
  try {
    if (meta.hasKind) {
      const { name, active, kind } = withKindSchema.parse(req.body);
      res.status(201).json(await repo.insert(key, { name, active, kind }));
    } else if (key === "units") {
      const { name, active, factor } = unitSchema.parse(req.body);
      assertDona(name, factor);
      res.status(201).json(await repo.insert(key, { name, active, kind: null, factor }));
    } else {
      const { name, active } = baseSchema.parse(req.body);
      res.status(201).json(await repo.insert(key, { name, active, kind: null }));
    }
  } catch (err) {
    if (err instanceof z.ZodError) throw err;
    if ((err as { code?: string }).code === "23505") throw conflict("Bunday katalog yozuvi allaqachon mavjud");
    throw err;
  }
});

catalogsRouter.patch("/:type/:id", allow("manager"), async (req, res) => {
  const key = catalogKey(String(req.params.type));
  const id = idParam(req);
  const before = await repo.get(key, id);
  if (!before) throw notFound("Katalog yozuvi topilmadi");
  const meta = repo.CATALOGS[key];
  try {
    const item = meta.hasKind
      ? await repo.update(key, id, withKindSchema.parse({ name: before.name, active: before.active, kind: before.kind, ...req.body }))
      : key === "units"
        ? await (async () => {
            const parsed = unitSchema.parse({ name: before.name, active: before.active, factor: before.factor ?? 1, ...req.body });
            assertDona(before.name, parsed.factor);
            assertDona(parsed.name, parsed.factor);
            return repo.update(key, id, { ...parsed, kind: null });
          })()
        : await repo.update(key, id, { ...baseSchema.parse({ name: before.name, active: before.active, ...req.body }), kind: null });
    if (!item) throw notFound("Katalog yozuvi topilmadi");
    res.json(item);
  } catch (err) {
    if (err instanceof z.ZodError) throw err;
    if ((err as { code?: string }).code === "23505") throw conflict("Bunday katalog yozuvi allaqachon mavjud");
    throw err;
  }
});
