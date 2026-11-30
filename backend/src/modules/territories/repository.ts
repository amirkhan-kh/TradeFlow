import { pool } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export interface TerritoryInput {
  name: string;
  code?: string | null;
  parent_id?: number | null;
  active: boolean;
}

const SELECT = `
  SELECT t.*,
    p.name AS parent_name,
    (SELECT COUNT(*)::int FROM clients c WHERE c.territory_id = t.id) AS clients_count,
    (SELECT COUNT(*)::int FROM users u WHERE u.territory_id = t.id) AS users_count
  FROM territories t
  LEFT JOIN territories p ON p.id = t.parent_id`;

export async function list({ page, limit, q, active }: PageQuery & { active?: boolean }) {
  const where = `WHERE ($1::text IS NULL OR t.name ILIKE '%' || $1 || '%' OR COALESCE(t.code,'') ILIKE '%' || $1 || '%')
    AND ($2::boolean IS NULL OR t.active = $2)`;
  const params = [q || null, active ?? null];
  const [items, count] = await Promise.all([
    pool.query(`${SELECT} ${where} ORDER BY t.name LIMIT $3 OFFSET $4`, [...params, limit, (page - 1) * limit]),
    pool.query(`SELECT COUNT(*) FROM territories t ${where}`, params),
  ]);
  return { items: items.rows, total: count.rows[0].count, page, limit };
}

export async function get(id: number) {
  const { rows } = await pool.query(`${SELECT} WHERE t.id = $1`, [id]);
  return rows[0];
}

export async function insert(t: TerritoryInput) {
  const { rows } = await pool.query(
    `INSERT INTO territories (name, code, parent_id, active) VALUES ($1,$2,$3,$4) RETURNING *`,
    [t.name, t.code || null, t.parent_id ?? null, t.active],
  );
  return rows[0];
}

export async function update(id: number, t: TerritoryInput) {
  const { rows } = await pool.query(
    `UPDATE territories SET name=$2, code=$3, parent_id=$4, active=$5 WHERE id=$1 RETURNING *`,
    [id, t.name, t.code || null, t.parent_id ?? null, t.active],
  );
  return rows[0];
}

/** Active territory name for syncing free-text region columns. */
export async function activeName(id: number): Promise<string | null> {
  const { rows } = await pool.query<{ name: string }>(`SELECT name FROM territories WHERE id=$1 AND active`, [id]);
  return rows[0]?.name ?? null;
}
