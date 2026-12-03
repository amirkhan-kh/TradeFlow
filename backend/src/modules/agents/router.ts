import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { pool } from "../../core/db.js";
import { HttpError, parse } from "../../core/http.js";
import * as locations from "./locations.js";

/** Field team KPIs: sales agents vs monthly plan, couriers by deliveries. */
export const agentsRouter = Router();

const presenceStatus = z.enum(["online", "waiting", "offline", "sleeping"]);

const locationSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  accuracy_m: z.coerce.number().min(0).max(50_000).nullish(),
  battery_pct: z.coerce.number().int().min(0).max(100).nullish(),
  status: presenceStatus.nullish(),
});

agentsRouter.post("/location", allow("agent", "courier"), async (req, res) => {
  locations.assertLocationRate(req.user!.id);
  const input = parse(locationSchema, req.body);
  res.json(
    await locations.upsert({
      user_id: req.user!.id,
      lat: input.lat,
      lng: input.lng,
      accuracy_m: input.accuracy_m ?? null,
      battery_pct: input.battery_pct ?? null,
      status: input.status ?? null,
    }),
  );
});

agentsRouter.get("/locations", allow("manager"), async (req, res) => {
  const raw = typeof req.query.status === "string" ? req.query.status : undefined;
  let status: z.infer<typeof presenceStatus> | undefined;
  if (raw) {
    const parsed = presenceStatus.safeParse(raw);
    if (!parsed.success) throw new HttpError(422, "status noto'g'ri");
    status = parsed.data;
  }
  res.json({ items: await locations.list(status) });
});

agentsRouter.get("/", async (req, res) => {
  let territoryId: number | null = null;
  if (req.query.territory_id != null && req.query.territory_id !== "") {
    const n = Number(req.query.territory_id);
    if (!Number.isInteger(n) || n < 1) throw new HttpError(422, "territory_id noto'g'ri");
    territoryId = n;
  }
  const supervisorId = req.user?.role === "manager" ? req.user.id : null;
  const [agents, couriers] = await Promise.all([
    pool.query(
      `
      SELECT u.id, u.full_name, u.phone, u.region, u.territory_id, t.name AS territory_name,
        CASE WHEN d.plan_source = 'manual' THEN d.plan ELSE u.monthly_plan END AS monthly_plan,
        COALESCE(m.revenue, 0) AS revenue_month,
        COALESCE(m.orders, 0)::int AS orders_month,
        COALESCE(pm.revenue, 0) AS revenue_prev_month,
        (SELECT COUNT(*) FROM clients c WHERE c.agent_id = u.id)::int AS clients,
        (SELECT COUNT(DISTINCT o.client_id) FROM orders o WHERE o.agent_id = u.id AND o.created_at >= date_trunc('month', now()))::int AS active_clients,
        (SELECT COALESCE(SUM(c.balance),0) FROM clients c WHERE c.agent_id = u.id AND c.balance > 0) AS clients_debt,
        ROUND(100.0 * COALESCE(m.revenue,0) / NULLIF(CASE WHEN d.plan_source = 'manual' THEN d.plan ELSE u.monthly_plan END, 0), 1) AS plan_pct
      FROM users u
      LEFT JOIN territories t ON t.id = u.territory_id
      LEFT JOIN kpi_definitions d ON d.role = 'agent' AND d.metric = 'revenue' AND d.active
      LEFT JOIN LATERAL (
        SELECT SUM(total) AS revenue, COUNT(*) AS orders FROM orders o
        WHERE o.agent_id = u.id AND o.status IN ('shipped','delivered') AND o.created_at >= date_trunc('month', now())
      ) m ON TRUE
      LEFT JOIN LATERAL (
        SELECT SUM(total) AS revenue FROM orders o
        WHERE o.agent_id = u.id AND o.status IN ('shipped','delivered')
          AND o.created_at >= date_trunc('month', now()) - interval '1 month' AND o.created_at < date_trunc('month', now())
      ) pm ON TRUE
      WHERE u.role = 'agent' AND u.active
        AND ($1::int IS NULL OR u.territory_id = $1)
        AND ($2::int IS NULL OR u.id IN (SELECT agent_id FROM manager_agents WHERE supervisor_id = $2))
      ORDER BY revenue_month DESC`,
      [territoryId, supervisorId],
    ),
    pool.query(`
      SELECT u.id, u.full_name, u.phone,
        COUNT(d.*) FILTER (WHERE d.status = 'delivered' AND d.delivered_at >= date_trunc('month', now()))::int AS delivered_month,
        COUNT(d.*) FILTER (WHERE d.status IN ('pending','on_route'))::int AS active,
        COUNT(d.*) FILTER (WHERE d.status = 'failed')::int AS failed
      FROM users u LEFT JOIN deliveries d ON d.courier_id = u.id
      WHERE u.role = 'courier' AND u.active
      GROUP BY u.id ORDER BY delivered_month DESC`),
  ]);
  res.json({ agents: agents.rows, couriers: couriers.rows });
});

