import { pool } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export type TaskStatus = "open" | "done" | "cancelled";

export interface TaskWrite {
  title: string;
  body: string | null;
  assignee_id: number;
  client_id: number | null;
  due_on: string | null;
}

const COLS = `t.id, t.title, t.body, t.assignee_id, t.client_id, t.due_on::text AS due_on, t.status,
  t.created_by, t.created_at, t.updated_at, u.full_name AS assignee_name, c.name AS client_name`;

const FROM = `FROM team_tasks t
  JOIN users u ON u.id = t.assignee_id
  LEFT JOIN clients c ON c.id = t.client_id`;

export async function list({ page, limit, q, status, assignee_id }: PageQuery & { assignee_id?: number }) {
  const where = `WHERE ($1::text IS NULL OR t.title ILIKE '%' || $1 || '%' OR t.body ILIKE '%' || $1 || '%'
      OR u.full_name ILIKE '%' || $1 || '%' OR c.name ILIKE '%' || $1 || '%')
    AND ($2::text IS NULL OR t.status = $2)
    AND ($3::int IS NULL OR t.assignee_id = $3)`;
  const params = [q || null, status || null, assignee_id ?? null];
  const [items, count] = await Promise.all([
    pool.query(
      `SELECT ${COLS} ${FROM} ${where}
       ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'done' THEN 1 ELSE 2 END, t.due_on NULLS LAST, t.id DESC
       LIMIT $4 OFFSET $5`,
      [...params, limit, (page - 1) * limit],
    ),
    pool.query(`SELECT COUNT(*) ${FROM} ${where}`, params),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page, limit };
}

export async function get(id: number) {
  const { rows } = await pool.query(`SELECT ${COLS} ${FROM} WHERE t.id=$1`, [id]);
  return rows[0] ?? null;
}

export async function insert(input: TaskWrite & { created_by: number }) {
  const { rows } = await pool.query(
    `INSERT INTO team_tasks (title, body, assignee_id, client_id, due_on, created_by)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [input.title, input.body, input.assignee_id, input.client_id, input.due_on, input.created_by],
  );
  return get(rows[0].id);
}

export async function update(id: number, input: TaskWrite) {
  const { rows } = await pool.query(
    `UPDATE team_tasks
     SET title=$2, body=$3, assignee_id=$4, client_id=$5, due_on=$6, updated_at=now()
     WHERE id=$1 RETURNING id`,
    [id, input.title, input.body, input.assignee_id, input.client_id, input.due_on],
  );
  return rows[0] ? get(rows[0].id) : null;
}

export async function setStatus(id: number, status: TaskStatus) {
  const { rows } = await pool.query(`UPDATE team_tasks SET status=$2, updated_at=now() WHERE id=$1 RETURNING id`, [id, status]);
  return rows[0] ? get(rows[0].id) : null;
}
