import { pool, type Db } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export type AllocationKind = "give" | "takeback";

export interface AllocationInput {
  user_id: number;
  product_id: number;
  warehouse_id: number;
  kind: AllocationKind;
  quantity: number;
  note: string | null;
  occurred_on: string;
}

export async function holding(db: Db, userId: number, productId: number) {
  const { rows } = await db.query<{ quantity: number }>(`SELECT quantity FROM agent_stock WHERE user_id=$1 AND product_id=$2`, [userId, productId]);
  return rows[0]?.quantity ?? 0;
}

export async function addHolding(db: Db, userId: number, productId: number, qty: number) {
  await db.query(
    `INSERT INTO agent_stock (user_id, product_id, quantity) VALUES ($1,$2,$3)
     ON CONFLICT (user_id, product_id) DO UPDATE SET quantity = agent_stock.quantity + EXCLUDED.quantity`,
    [userId, productId, qty],
  );
}

/** Returns the quantity left, or null when the agent does not hold enough. */
export async function takeHolding(db: Db, userId: number, productId: number, qty: number) {
  const { rows } = await db.query<{ quantity: number }>(
    `UPDATE agent_stock SET quantity = quantity - $3
     WHERE user_id=$1 AND product_id=$2 AND quantity >= $3
     RETURNING quantity`,
    [userId, productId, qty],
  );
  return rows[0]?.quantity ?? null;
}

export async function summary({ page, limit, q, user_id }: PageQuery & { user_id?: number }) {
  const where = `WHERE s.quantity > 0
    AND ($1::text IS NULL OR u.full_name ILIKE '%' || $1 || '%' OR p.name ILIKE '%' || $1 || '%')
    AND ($2::int IS NULL OR s.user_id = $2)`;
  const params = [q || null, user_id ?? null];
  const [items, count] = await Promise.all([
    pool.query(
      `SELECT s.user_id, u.full_name, s.product_id, p.name AS product_name, s.quantity
       FROM agent_stock s
       JOIN users u ON u.id = s.user_id
       JOIN products p ON p.id = s.product_id
       ${where}
       ORDER BY u.full_name, p.name
       LIMIT $3 OFFSET $4`,
      [...params, limit, (page - 1) * limit],
    ),
    pool.query(
      `SELECT COUNT(*) FROM agent_stock s
       JOIN users u ON u.id = s.user_id
       JOIN products p ON p.id = s.product_id
       ${where}`,
      params,
    ),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page, limit };
}

export async function list(userId: number, { page, limit }: PageQuery) {
  const [items, count] = await Promise.all([
    pool.query(
      `SELECT a.id, a.kind, a.quantity, a.note, a.occurred_on::text AS occurred_on, a.warehouse_id, w.name AS warehouse_name,
              a.product_id, p.name AS product_name, a.movement_id
       FROM agent_allocations a
       JOIN warehouses w ON w.id = a.warehouse_id
       JOIN products p ON p.id = a.product_id
       WHERE a.user_id=$1
       ORDER BY a.occurred_on DESC, a.id DESC
       LIMIT $2 OFFSET $3`,
      [userId, limit, (page - 1) * limit],
    ),
    pool.query(`SELECT COUNT(*) FROM agent_allocations WHERE user_id=$1`, [userId]),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page, limit };
}

export async function insert(db: Db, input: AllocationInput & { movement_id: number; created_by: number }) {
  const { rows } = await db.query(
    `INSERT INTO agent_allocations (user_id, product_id, warehouse_id, kind, quantity, note, occurred_on, movement_id, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     RETURNING id, user_id, product_id, warehouse_id, kind, quantity, note, occurred_on::text AS occurred_on, movement_id, created_by`,
    [input.user_id, input.product_id, input.warehouse_id, input.kind, input.quantity, input.note, input.occurred_on, input.movement_id, input.created_by],
  );
  return rows[0];
}
