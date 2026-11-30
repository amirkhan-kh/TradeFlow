import { pool, type Db } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export type VisitStatus = "planned" | "done" | "skipped" | "failed";

export interface VisitRow {
  id: number;
  agent_id: number;
  client_id: number;
  planned_at: string;
  status: VisitStatus;
  outcome: string | null;
  refusal_reason_id: number | null;
  checkin_at: string | null;
  lat: number | null;
  lng: number | null;
}

const SELECT = `
  SELECT v.*,
    a.full_name AS agent_name,
    c.name AS client_name,
    c.region,
    t.name AS territory_name,
    rr.name AS refusal_reason_name,
    (SELECT COUNT(*)::int FROM photo_reports pr WHERE pr.visit_id = v.id) AS photo_count
  FROM visits v
  JOIN users a ON a.id = v.agent_id
  JOIN clients c ON c.id = v.client_id
  LEFT JOIN territories t ON t.id = c.territory_id
  LEFT JOIN refusal_reasons rr ON rr.id = v.refusal_reason_id`;

export async function list({
  page,
  limit,
  q,
  status,
  agent_id,
  date,
  territory_id,
}: PageQuery & { agent_id?: number; date?: string; territory_id?: number }) {
  const where = `WHERE ($1::text IS NULL OR c.name ILIKE '%' || $1 || '%' OR a.full_name ILIKE '%' || $1 || '%')
    AND ($2::text IS NULL OR v.status = $2)
    AND ($3::int IS NULL OR v.agent_id = $3)
    AND ($4::date IS NULL OR v.planned_at = $4::date)
    AND ($5::int IS NULL OR c.territory_id = $5)`;
  const params = [q || null, status || null, agent_id ?? null, date || null, territory_id ?? null];
  const [items, count, counts] = await Promise.all([
    pool.query(
      `${SELECT} ${where}
       ORDER BY v.planned_at DESC, a.full_name, c.name
       LIMIT $6 OFFSET $7`,
      [...params, limit, (page - 1) * limit],
    ),
    pool.query(
      `SELECT COUNT(*) FROM visits v
       JOIN users a ON a.id = v.agent_id
       JOIN clients c ON c.id = v.client_id
       ${where}`,
      params,
    ),
    pool.query<{ status: string; count: number }>(
      `SELECT v.status, COUNT(*)::int AS count FROM visits v
       JOIN clients c ON c.id = v.client_id
       WHERE ($1::int IS NULL OR v.agent_id = $1)
         AND ($2::date IS NULL OR v.planned_at = $2::date)
         AND ($3::int IS NULL OR c.territory_id = $3)
       GROUP BY v.status`,
      [agent_id ?? null, date || null, territory_id ?? null],
    ),
  ]);
  return {
    items: items.rows,
    total: count.rows[0].count,
    page,
    limit,
    counts: Object.fromEntries(counts.rows.map((r) => [r.status, r.count])) as Record<string, number>,
  };
}

export async function get(id: number, db: Db = pool) {
  const { rows } = await db.query(`${SELECT} WHERE v.id=$1`, [id]);
  return rows[0] as (VisitRow & Record<string, unknown>) | undefined;
}

export async function lock(db: Db, id: number) {
  const { rows } = await db.query<VisitRow>(`SELECT * FROM visits WHERE id=$1 FOR UPDATE`, [id]);
  return rows[0];
}

export async function insertMany(
  db: Db,
  rows: { agent_id: number; client_id: number; planned_at: string }[],
) {
  const created = [];
  for (const r of rows) {
    const { rows: out } = await db.query(
      `INSERT INTO visits (agent_id, client_id, planned_at)
       VALUES ($1,$2,$3::date)
       ON CONFLICT (agent_id, client_id, planned_at) DO NOTHING
       RETURNING *`,
      [r.agent_id, r.client_id, r.planned_at],
    );
    if (out[0]) created.push(out[0]);
  }
  return created;
}

export async function patch(
  db: Db,
  id: number,
  fields: {
    status?: VisitStatus;
    outcome?: string | null;
    refusal_reason_id?: number | null;
    checkin_at?: Date | string | null;
    lat?: number | null;
    lng?: number | null;
  },
) {
  const { rows } = await db.query(
    `UPDATE visits SET
       status = COALESCE($2, status),
       outcome = COALESCE($3, outcome),
       refusal_reason_id = COALESCE($4, refusal_reason_id),
       checkin_at = COALESCE($5::timestamptz, checkin_at),
       lat = COALESCE($6, lat),
       lng = COALESCE($7, lng)
     WHERE id=$1 RETURNING *`,
    [
      id,
      fields.status ?? null,
      fields.outcome ?? null,
      fields.refusal_reason_id ?? null,
      fields.checkin_at ?? null,
      fields.lat ?? null,
      fields.lng ?? null,
    ],
  );
  return rows[0];
}
