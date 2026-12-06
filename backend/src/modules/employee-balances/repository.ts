import { pool, type Db } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export type EntryKind = "in" | "out";

export interface EntryInput {
  user_id: number;
  kind: EntryKind;
  amount: number;
  note: string | null;
  occurred_on: string;
}

const BALANCE = `COALESCE(SUM(CASE WHEN kind = 'in' THEN amount ELSE -amount END), 0)`;

export async function balance(userId: number, db: Db = pool) {
  const { rows } = await db.query<{ balance: number }>(`SELECT ${BALANCE} AS balance FROM employee_ledger WHERE user_id=$1`, [userId]);
  return rows[0]?.balance ?? 0;
}

export async function summary({ page, limit, q, user_id }: PageQuery & { user_id?: number }) {
  const where = `WHERE ($1::text IS NULL OR u.full_name ILIKE '%' || $1 || '%')
    AND ($2::int IS NULL OR l.user_id = $2)`;
  const params = [q || null, user_id ?? null];
  const [items, count] = await Promise.all([
    pool.query(
      `SELECT u.id AS user_id, u.full_name, u.role,
              SUM(CASE WHEN l.kind = 'in' THEN l.amount ELSE -l.amount END) AS balance
       FROM employee_ledger l
       JOIN users u ON u.id = l.user_id
       ${where}
       GROUP BY u.id, u.full_name, u.role
       ORDER BY u.full_name
       LIMIT $3 OFFSET $4`,
      [...params, limit, (page - 1) * limit],
    ),
    pool.query(
      `SELECT COUNT(*) FROM (
         SELECT u.id FROM employee_ledger l JOIN users u ON u.id = l.user_id ${where} GROUP BY u.id
       ) s`,
      params,
    ),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page, limit };
}

export async function list(userId: number, { page, limit }: PageQuery) {
  const [items, count] = await Promise.all([
    pool.query(
      `SELECT l.id, l.user_id, l.kind, l.amount, l.note, l.occurred_on::text AS occurred_on, l.created_by, l.created_at
       FROM employee_ledger l
       WHERE l.user_id=$1
       ORDER BY l.occurred_on DESC, l.id DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, (page - 1) * limit],
    ),
    pool.query(`SELECT COUNT(*) FROM employee_ledger WHERE user_id=$1`, [userId]),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page, limit };
}

export async function insert(db: Db, input: EntryInput & { created_by: number }) {
  const { rows } = await db.query(
    `INSERT INTO employee_ledger (user_id, kind, amount, note, occurred_on, created_by)
     SELECT $1, $2, $3, $4, $5, $6
     WHERE $2 <> 'out'
        OR COALESCE((SELECT SUM(CASE WHEN kind = 'in' THEN amount ELSE -amount END) FROM employee_ledger WHERE user_id=$1), 0) >= $3::numeric
     RETURNING id, user_id, kind, amount, note, occurred_on::text AS occurred_on, created_by, created_at`,
    [input.user_id, input.kind, input.amount, input.note, input.occurred_on, input.created_by],
  );
  return rows[0] ?? null;
}
