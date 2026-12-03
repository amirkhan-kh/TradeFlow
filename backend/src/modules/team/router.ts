import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { HttpError, idParam, notFound, parse } from "../../core/http.js";
import { KPI_ROLES, type KpiRole, kpis, replaceTeam, team, updateKpi } from "./repository.js";

const round = (n: number) => Math.round(n * 100) / 100;

const patchSchema = z.object({
  plan_source: z.enum(["manual", "monthly_plan"]),
  plan: z.coerce.number().min(0).max(1e12),
  active: z.boolean(),
});

const assignSchema = z.object({
  agent_ids: z.array(z.coerce.number().int().positive()).max(200),
});

function roleOf(raw: unknown) {
  if (raw == null || raw === "") return undefined;
  if (typeof raw !== "string" || !(KPI_ROLES as readonly string[]).includes(raw)) throw new HttpError(422, "Rol noto'g'ri");
  return raw as KpiRole;
}

export const teamRouter = Router();
teamRouter.use(allow());

teamRouter.get("/kpis", async (req, res) => {
  res.json({ items: await kpis(roleOf(req.query.role)) });
});

teamRouter.patch("/kpis/:id", async (req, res) => {
  const body = parse(patchSchema, req.body);
  const row = await updateKpi(idParam(req), { ...body, plan: round(body.plan) });
  if (!row) throw notFound("KPI topilmadi");
  res.json(row);
});

teamRouter.get("/", async (_req, res) => {
  res.json({ items: await team() });
});

teamRouter.put("/:id", async (req, res) => {
  const body = parse(assignSchema, req.body);
  const agentIds = [...new Set(body.agent_ids)];
  const result = await replaceTeam(idParam(req), agentIds);
  if (result === "supervisor") throw new HttpError(422, "Rahbar topilmadi yoki bu menejer emas");
  if (result === "agent") throw new HttpError(422, "Agent topilmadi yoki faol emas");
  res.status(204).end();
});
