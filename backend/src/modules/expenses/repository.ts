import { pool } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export const CATEGORIES = ["rent", "salary", "transport", "other"] as const;
export type ExpenseCategory = (typeof CATEGORIES)[number];

export interface ExpenseInput {
  spent_on: string;
  category: ExpenseCategory;
  amount: number;
  note?: string | null;
  user_id: number | null;
}

export interface ExpenseQuery {
  from?: string;
  to?: string;
  category?: ExpenseCategory;
}

/**
 * An order belongs to the period when its ship movement does.
 * Delivery does not write a movement, so delivering later does not move the sale.
 * A failed-delivery restock (`restock:`) is not a sale.
 */
const SOLD_IN_PERIOD = `o.status IN ('shipped','delivered')
  AND EXISTS (
    SELECT 1 FROM stock_movements m
    WHERE m.reference = o.number
      AND m.type IN ('in','out')
      AND COALESCE(m.idempotency_key, '') NOT LIKE 'restock:%'
      AND (m.created_at AT TIME ZONE 'UTC')::date BETWEEN $1::date AND $2::date
  )`;

export async function list({ page, limit, from, to, category }: PageQuery & ExpenseQuery) {
  const where = `WHERE ($1::date IS NULL OR e.spent_on >= $1)
    AND ($2::date IS NULL OR e.spent_on <= $2)
    AND ($3::text IS NULL OR e.category = $3)`;
  const params = [from ?? null, to ?? null, category ?? null];
  const [items, count] = await Promise.all([
    pool.query(
      `SELECT e.*, u.full_name AS user_name
       FROM expenses e LEFT JOIN users u ON u.id = e.user_id
       ${where}
       ORDER BY e.spent_on DESC, e.id DESC
       LIMIT $4 OFFSET $5`,
      [...params, limit, (page - 1) * limit],
    ),
    pool.query(`SELECT COUNT(*) FROM expenses e ${where}`, params),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page, limit };
}

export async function insert(input: ExpenseInput) {
  const { rows } = await pool.query(
    `INSERT INTO expenses (spent_on, category, amount, note, user_id)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [input.spent_on, input.category, input.amount, input.note ?? null, input.user_id],
  );
  return rows[0];
}

export async function remove(id: number) {
  const { rows } = await pool.query(`DELETE FROM expenses WHERE id=$1 RETURNING id`, [id]);
  return rows[0] ?? null;
}

export async function pnl(from: string, to: string) {
  const [sales, cogs, expenseSum, cashIn, supplierOut, cash] = await Promise.all([
    pool.query<{ amount: number }>(
      `SELECT COALESCE(ROUND(SUM(o.total)::numeric, 2), 0) AS amount FROM orders o WHERE ${SOLD_IN_PERIOD}`,
      [from, to],
    ),
    pool.query<{ amount: number }>(
      `SELECT COALESCE(ROUND(SUM((CASE WHEN i.line_kind = 'return' THEN -i.quantity ELSE i.quantity END) * p.cost / COALESCE((SELECT u.factor FROM units u WHERE u.name = p.unit), 1))::numeric, 2), 0) AS amount
       FROM orders o
       JOIN order_items i ON i.order_id = o.id
       JOIN products p ON p.id = i.product_id
       WHERE ${SOLD_IN_PERIOD}`,
      [from, to],
    ),
    pool.query<{ amount: number }>(
      `SELECT COALESCE(ROUND(SUM(amount)::numeric, 2), 0) AS amount FROM expenses WHERE spent_on BETWEEN $1::date AND $2::date`,
      [from, to],
    ),
    pool.query<{ amount: number }>(
      `SELECT COALESCE(ROUND(SUM(amount)::numeric, 2), 0) AS amount FROM payments
       WHERE (created_at AT TIME ZONE 'UTC')::date BETWEEN $1::date AND $2::date`,
      [from, to],
    ),
    pool.query<{ amount: number }>(
      `SELECT COALESCE(ROUND(SUM(amount)::numeric, 2), 0) AS amount FROM supplier_payments
       WHERE (created_at AT TIME ZONE 'UTC')::date BETWEEN $1::date AND $2::date`,
      [from, to],
    ),
    pool.query(
      `SELECT * FROM (
         SELECT p.created_at AS at, 'payment' AS kind, c.name AS label, p.amount AS amount_in, 0::numeric AS amount_out
         FROM payments p JOIN clients c ON c.id = p.client_id
         WHERE (p.created_at AT TIME ZONE 'UTC')::date BETWEEN $1::date AND $2::date
         UNION ALL
         SELECT e.spent_on::timestamptz, 'expense', e.category, 0, e.amount
         FROM expenses e WHERE e.spent_on BETWEEN $1::date AND $2::date
         UNION ALL
         SELECT sp.created_at, 'supplier_payment', s.name, 0, sp.amount
         FROM supplier_payments sp JOIN suppliers s ON s.id = sp.supplier_id
         WHERE (sp.created_at AT TIME ZONE 'UTC')::date BETWEEN $1::date AND $2::date
       ) t ORDER BY at DESC LIMIT 200`,
      [from, to],
    ),
  ]);
  const salesN = Number(sales.rows[0]?.amount ?? 0);
  const cogsN = Number(cogs.rows[0]?.amount ?? 0);
  const expensesN = Number(expenseSum.rows[0]?.amount ?? 0);
  const cashInN = Number(cashIn.rows[0]?.amount ?? 0);
  const supplierN = Number(supplierOut.rows[0]?.amount ?? 0);
  const cashOut = Math.round((supplierN + expensesN) * 100) / 100;
  return {
    from,
    to,
    sales: salesN,
    cogs: cogsN,
    expenses: expensesN,
    profit: Math.round((salesN - cogsN - expensesN) * 100) / 100,
    cash_in: cashInN,
    cash_out: cashOut,
    cash_net: Math.round((cashInN - cashOut) * 100) / 100,
    cash: cash.rows,
  };
}
