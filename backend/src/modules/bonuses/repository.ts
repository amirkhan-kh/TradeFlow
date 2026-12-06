import { pool, type Db } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export interface BonusInput {
  name: string;
  kind: "product" | "discount";
  product_id: number;
  min_qty: number;
  bonus_product_id: number | null;
  bonus_qty: number | null;
  discount_pct: number | null;
  active: boolean;
}

const RETURNING = `b.*, p.name AS product_name, bp.name AS bonus_product_name`;
const JOINS = `FROM bonuses b
  JOIN products p ON p.id = b.product_id
  LEFT JOIN products bp ON bp.id = b.bonus_product_id`;

export async function activeProduct(id: number) {
  const { rows } = await pool.query(`SELECT id FROM products WHERE id=$1 AND active`, [id]);
  return rows[0] ?? null;
}

export async function list({ page, limit, q, active }: PageQuery & { active?: boolean }) {
  const where = `WHERE ($1::text IS NULL OR b.name ILIKE '%' || $1 || '%' OR p.name ILIKE '%' || $1 || '%')
    AND ($2::boolean IS NULL OR b.active = $2)`;
  const params = [q || null, active ?? null];
  const [items, count] = await Promise.all([
    pool.query(`SELECT ${RETURNING} ${JOINS} ${where} ORDER BY b.name LIMIT $3 OFFSET $4`, [...params, limit, (page - 1) * limit]),
    pool.query(`SELECT COUNT(*) ${JOINS} ${where}`, params),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page, limit };
}

export async function get(id: number) {
  const { rows } = await pool.query(`SELECT ${RETURNING} ${JOINS} WHERE b.id=$1`, [id]);
  return rows[0] ?? null;
}

export async function match(productId: number, qty: number) {
  const { rows } = await pool.query(
    `SELECT ${RETURNING} ${JOINS}
     WHERE b.product_id=$1 AND b.active AND b.min_qty <= $2
     ORDER BY b.min_qty DESC, b.id`,
    [productId, qty],
  );
  return rows;
}

/** One active rule for a sold line: the highest min_qty the quantity reaches. */
export async function bestForSale(db: Db, productId: number, qty: number) {
  const { rows } = await db.query<{
    kind: "product" | "discount";
    bonus_product_id: number | null;
    bonus_qty: number | null;
    discount_pct: string | null;
  }>(
    `SELECT kind, bonus_product_id, bonus_qty, discount_pct
     FROM bonuses
     WHERE product_id=$1 AND active AND min_qty <= $2
     ORDER BY min_qty DESC, id
     LIMIT 1`,
    [productId, qty],
  );
  return rows[0] ?? null;
}

export async function insert(input: BonusInput) {
  const { rows } = await pool.query(
    `INSERT INTO bonuses (name, kind, product_id, min_qty, bonus_product_id, bonus_qty, discount_pct, active)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [input.name, input.kind, input.product_id, input.min_qty, input.bonus_product_id, input.bonus_qty, input.discount_pct, input.active],
  );
  return get(Number(rows[0].id));
}

export async function update(id: number, input: BonusInput) {
  const { rows } = await pool.query(`UPDATE bonuses SET name=$2, kind=$3, product_id=$4, min_qty=$5, bonus_product_id=$6, bonus_qty=$7, discount_pct=$8, active=$9 WHERE id=$1 RETURNING id`, [
    id,
    input.name,
    input.kind,
    input.product_id,
    input.min_qty,
    input.bonus_product_id,
    input.bonus_qty,
    input.discount_pct,
    input.active,
  ]);
  return rows[0] ? get(id) : null;
}
