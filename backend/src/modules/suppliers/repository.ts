import { pool, type Db } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export interface SupplierInput {
  name: string;
  phone?: string | null;
  inn?: string | null;
  address?: string | null;
  note?: string | null;
  active?: boolean;
}

export async function list({ page, limit, q, active }: PageQuery & { active?: boolean }) {
  const where = `WHERE ($1::text IS NULL OR s.name ILIKE '%' || $1 || '%' OR s.phone ILIKE '%' || $1 || '%' OR s.inn ILIKE '%' || $1 || '%')
    AND ($2::bool IS NULL OR s.active = $2)`;
  const params = [q || null, active ?? null];
  const [items, count] = await Promise.all([
    pool.query(
      `SELECT s.*,
         (SELECT COUNT(*)::int FROM warehouse_docs d WHERE d.supplier_id = s.id) AS doc_count
       FROM suppliers s
       ${where}
       ORDER BY s.name
       LIMIT $3 OFFSET $4`,
      [...params, limit, (page - 1) * limit],
    ),
    pool.query(`SELECT COUNT(*) FROM suppliers s ${where}`, params),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page, limit };
}

export async function get(id: number) {
  const { rows } = await pool.query(`SELECT * FROM suppliers WHERE id=$1`, [id]);
  return rows[0] ?? null;
}

export async function isActive(db: Db, id: number) {
  const { rows } = await db.query(`SELECT id FROM suppliers WHERE id=$1 AND active`, [id]);
  return Boolean(rows[0]);
}

export async function insert(input: SupplierInput) {
  const { rows } = await pool.query(
    `INSERT INTO suppliers (name, phone, inn, address, note, active)
     VALUES ($1,$2,$3,$4,$5,COALESCE($6, TRUE)) RETURNING *`,
    [input.name, input.phone ?? null, input.inn ?? null, input.address ?? null, input.note ?? null, input.active ?? null],
  );
  return rows[0];
}

export async function changeBalance(db: Db, id: number, delta: number) {
  await db.query(`UPDATE suppliers SET balance = balance + $2 WHERE id=$1`, [id, delta]);
}

export async function ledger(id: number) {
  const { rows } = await pool.query(
    `SELECT * FROM (
       SELECT CASE WHEN d.type = 'supplier_return' THEN 'return' ELSE 'receipt' END AS kind,
              d.number AS ref,
              GREATEST(d.ap_amount, 0) AS debit,
              GREATEST(-d.ap_amount, 0) AS credit,
              d.confirmed_at AS at
       FROM warehouse_docs d
       WHERE d.supplier_id = $1 AND d.status = 'confirmed' AND d.type IN ('receipt', 'supplier_return')
       UNION ALL
       SELECT 'payment', p.method, 0, p.amount, p.created_at
       FROM supplier_payments p WHERE p.supplier_id = $1
     ) t ORDER BY at DESC LIMIT 100`,
    [id],
  );
  return rows;
}

export async function listPayments({ page, limit, q }: PageQuery) {
  const where = `WHERE ($1::text IS NULL OR s.name ILIKE '%' || $1 || '%')`;
  const params = [q || null];
  const [items, count, summary] = await Promise.all([
    pool.query(
      `SELECT p.*, s.name AS supplier_name, u.full_name AS user_name
       FROM supplier_payments p
       JOIN suppliers s ON s.id = p.supplier_id
       LEFT JOIN users u ON u.id = p.user_id
       ${where}
       ORDER BY p.created_at DESC
       LIMIT $2 OFFSET $3`,
      [...params, limit, (page - 1) * limit],
    ),
    pool.query(`SELECT COUNT(*) FROM supplier_payments p JOIN suppliers s ON s.id = p.supplier_id ${where}`, params),
    pool.query(`
      SELECT
        COALESCE(SUM(amount) FILTER (WHERE created_at >= date_trunc('month', now())), 0) AS month_total,
        COALESCE(SUM(amount) FILTER (WHERE created_at >= date_trunc('day', now())), 0) AS today_total,
        (SELECT COALESCE(SUM(balance), 0) FROM suppliers WHERE balance > 0) AS payables
      FROM supplier_payments`),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page, limit, summary: summary.rows[0] };
}

export async function update(id: number, input: SupplierInput) {
  const { rows } = await pool.query(
    `UPDATE suppliers SET name=$2, phone=$3, inn=$4, address=$5, note=$6, active=COALESCE($7, active)
     WHERE id=$1 RETURNING *`,
    [id, input.name, input.phone ?? null, input.inn ?? null, input.address ?? null, input.note ?? null, input.active ?? null],
  );
  return rows[0] ?? null;
}
