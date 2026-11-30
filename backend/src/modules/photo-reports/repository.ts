import { pool } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export interface PhotoInput {
  visit_id?: number | null;
  agent_id: number;
  client_id: number;
  category_id: number;
  caption?: string | null;
  storage_key: string;
  mime_type: string;
}

const SELECT = `
  SELECT p.*,
    u.full_name AS agent_name,
    c.name AS client_name,
    cat.name AS category_name,
    v.planned_at AS visit_planned_at
  FROM photo_reports p
  JOIN users u ON u.id = p.agent_id
  JOIN clients c ON c.id = p.client_id
  JOIN photo_report_categories cat ON cat.id = p.category_id
  LEFT JOIN visits v ON v.id = p.visit_id`;

export async function list({
  page,
  limit,
  q,
  agent_id,
  client_id,
  category_id,
  visit_id,
  date,
}: PageQuery & {
  agent_id?: number;
  client_id?: number;
  category_id?: number;
  visit_id?: number;
  date?: string;
}) {
  const where = `WHERE ($1::text IS NULL OR c.name ILIKE '%' || $1 || '%' OR u.full_name ILIKE '%' || $1 || '%' OR COALESCE(p.caption,'') ILIKE '%' || $1 || '%')
    AND ($2::int IS NULL OR p.agent_id = $2)
    AND ($3::int IS NULL OR p.client_id = $3)
    AND ($4::int IS NULL OR p.category_id = $4)
    AND ($5::int IS NULL OR p.visit_id = $5)
    AND ($6::date IS NULL OR p.created_at::date = $6::date)`;
  const params = [q || null, agent_id ?? null, client_id ?? null, category_id ?? null, visit_id ?? null, date || null];
  const [items, count] = await Promise.all([
    pool.query(`${SELECT} ${where} ORDER BY p.created_at DESC LIMIT $7 OFFSET $8`, [...params, limit, (page - 1) * limit]),
    pool.query(
      `SELECT COUNT(*) FROM photo_reports p
       JOIN users u ON u.id = p.agent_id
       JOIN clients c ON c.id = p.client_id
       ${where}`,
      params,
    ),
  ]);
  return {
    items: items.rows.map((r) => ({ ...r, image_url: `/photo-reports/${r.id}/image` })),
    total: count.rows[0].count,
    page,
    limit,
  };
}

export async function get(id: number) {
  const { rows } = await pool.query(`${SELECT} WHERE p.id=$1`, [id]);
  const row = rows[0];
  if (!row) return undefined;
  return { ...row, image_url: `/photo-reports/${row.id}/image` };
}

export async function insert(input: PhotoInput) {
  const { rows } = await pool.query(
    `INSERT INTO photo_reports (visit_id, agent_id, client_id, category_id, caption, storage_key, mime_type)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [
      input.visit_id ?? null,
      input.agent_id,
      input.client_id,
      input.category_id,
      input.caption ?? null,
      input.storage_key,
      input.mime_type,
    ],
  );
  return { ...rows[0], image_url: `/photo-reports/${rows[0].id}/image` };
}
