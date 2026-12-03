import { pool, tx } from "../../core/db.js";

export const KPI_ROLES = ["agent", "courier", "manager"] as const;
export type KpiRole = (typeof KPI_ROLES)[number];

export interface KpiInput {
  plan_source: "manual" | "monthly_plan";
  plan: number;
  active: boolean;
}

export async function kpis(role?: KpiRole) {
  const { rows } = await pool.query(
    `SELECT id, role, metric, plan_source, plan, active FROM kpi_definitions
     WHERE ($1::text IS NULL OR role = $1) ORDER BY role, metric`,
    [role ?? null],
  );
  return rows;
}

export async function updateKpi(id: number, input: KpiInput) {
  const { rows } = await pool.query(
    `UPDATE kpi_definitions SET plan_source=$2, plan=$3, active=$4 WHERE id=$1 RETURNING id, role, metric, plan_source, plan, active`,
    [id, input.plan_source, input.plan, input.active],
  );
  return rows[0];
}

export async function team() {
  const { rows } = await pool.query(
    `SELECT u.id, u.full_name,
       COALESCE(json_agg(json_build_object('id', a.id, 'full_name', a.full_name) ORDER BY a.full_name)
         FILTER (WHERE a.id IS NOT NULL), '[]') AS agents
     FROM users u
     LEFT JOIN manager_agents m ON m.supervisor_id = u.id
     LEFT JOIN users a ON a.id = m.agent_id
     WHERE u.role = 'manager' AND u.active
     GROUP BY u.id ORDER BY u.full_name`,
  );
  return rows;
}

/** Replaces one manager's agents. An agent already under someone else moves here. */
export async function replaceTeam(supervisorId: number, agentIds: number[]) {
  return tx(async (db) => {
    const supervisor = await db.query(`SELECT 1 FROM users WHERE id=$1 AND role='manager' AND active`, [supervisorId]);
    if (!supervisor.rowCount) return "supervisor" as const;
    if (agentIds.length) {
      const agents = await db.query(`SELECT id FROM users WHERE id = ANY($1::int[]) AND role = 'agent' AND active`, [agentIds]);
      if (agents.rowCount !== agentIds.length) return "agent" as const;
    }
    await db.query(`DELETE FROM manager_agents WHERE supervisor_id = $1 OR agent_id = ANY($2::int[])`, [supervisorId, agentIds]);
    if (agentIds.length) {
      await db.query(`INSERT INTO manager_agents (supervisor_id, agent_id) SELECT $1, unnest($2::int[])`, [supervisorId, agentIds]);
    }
    return "ok" as const;
  });
}
