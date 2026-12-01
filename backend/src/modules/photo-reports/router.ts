import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { pool } from "../../core/db.js";
import { HttpError, idParam, notFound, pageOf, parse } from "../../core/http.js";
import { assertAssignee } from "../users/service.js";
import * as repo from "./repository.js";
import { readPhoto, savePhotoBase64 } from "./storage.js";

const createSchema = z.object({
  visit_id: z.coerce.number().int().positive().nullish(),
  agent_id: z.coerce.number().int().positive().nullish(),
  client_id: z.coerce.number().int().positive(),
  category_id: z.coerce.number().int().positive(),
  caption: z.string().trim().max(500).optional(),
  image_base64: z.string().min(32, "Rasm majburiy"),
  mime_type: z.string().trim().optional(),
});

function intQuery(raw: unknown, label: string) {
  if (raw == null || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new HttpError(422, `${label} noto'g'ri`);
  return n;
}

export const photoReportsRouter = Router();

photoReportsRouter.get("/", async (req, res) => {
  const actor = req.user!;
  let agent_id = intQuery(req.query.agent_id, "agent_id");
  if (actor.role === "agent") agent_id = actor.id;
  const date = typeof req.query.date === "string" && req.query.date ? req.query.date : undefined;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(422, "Sana noto'g'ri");
  res.json(
    await repo.list({
      ...pageOf(req),
      agent_id,
      client_id: intQuery(req.query.client_id, "client_id"),
      category_id: intQuery(req.query.category_id, "category_id"),
      visit_id: intQuery(req.query.visit_id, "visit_id"),
      date,
    }),
  );
});

photoReportsRouter.get("/:id/image", async (req, res) => {
  const row = await repo.get(idParam(req));
  if (!row) throw notFound("Foto hisobot topilmadi");
  const actor = req.user!;
  if (actor.role === "agent" && row.agent_id !== actor.id) throw new HttpError(403, "Ruxsat yo'q");
  const buf = await readPhoto(row.storage_key);
  res.setHeader("Content-Type", row.mime_type || "image/jpeg");
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.send(buf);
});

photoReportsRouter.get("/:id", async (req, res) => {
  const row = await repo.get(idParam(req));
  if (!row) throw notFound("Foto hisobot topilmadi");
  const actor = req.user!;
  if (actor.role === "agent" && row.agent_id !== actor.id) throw new HttpError(403, "Ruxsat yo'q");
  res.json(row);
});

photoReportsRouter.post("/", allow("manager", "admin", "agent"), async (req, res) => {
  const input = parse(createSchema, req.body);
  const actor = req.user!;
  let agent_id = input.agent_id ?? actor.id;
  let client_id = input.client_id;
  let visit_id = input.visit_id ?? null;

  if (actor.role === "agent") agent_id = actor.id;

  if (visit_id != null) {
    const { rows } = await pool.query<{ agent_id: number; client_id: number }>(
      `SELECT agent_id, client_id FROM visits WHERE id=$1`,
      [visit_id],
    );
    const visit = rows[0];
    if (!visit) throw new HttpError(422, "Tashrif topilmadi");
    if (actor.role === "agent" && visit.agent_id !== actor.id) throw new HttpError(403, "Ruxsat yo'q");
    agent_id = visit.agent_id;
    client_id = visit.client_id;
  } else {
    await assertAssignee(agent_id, ["agent"]);
    const { rows } = await pool.query(`SELECT id FROM clients WHERE id=$1`, [client_id]);
    if (!rows[0]) throw new HttpError(422, "Mijoz topilmadi");
  }

  const { rows: cats } = await pool.query(
    `SELECT id FROM photo_report_categories WHERE id=$1 AND active`,
    [input.category_id],
  );
  if (!cats[0]) throw new HttpError(422, "Foto kategoriya topilmadi yoki faol emas");

  const saved = await savePhotoBase64(input.image_base64, input.mime_type);
  const row = await repo.insert({
    visit_id,
    agent_id,
    client_id,
    category_id: input.category_id,
    caption: input.caption ?? null,
    storage_key: saved.storage_key,
    mime_type: saved.mime_type,
  });
  res.status(201).json(row);
});
