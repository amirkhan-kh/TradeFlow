import { pool, type Db } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export interface PriceListInput {
  name: string;
  active: boolean;
}

/** List price when the product has a row, otherwise the product card price. Inactive products are omitted. */
export async function resolvePrices(db: Db, productIds: number[], listId: number | null) {
  if (!productIds.length) return new Map<number, number>();
  const { rows } = await db.query<{ id: number; price: number }>(
    `SELECT p.id, COALESCE(l.price, p.price) AS price
     FROM products p
     LEFT JOIN prices l ON l.product_id = p.id AND l.list_id = $2
     WHERE p.id = ANY($1::int[]) AND p.active`,
    [productIds, listId],
  );
  return new Map(rows.map((row) => [row.id, Number(row.price)]));
}

export async function get(id: number) {
  const { rows } = await pool.query(`SELECT * FROM price_lists WHERE id=$1`, [id]);
  return rows[0] as { id: number; name: string; active: boolean } | undefined;
}

export async function assignable(id: number) {
  const { rows } = await pool.query(`SELECT id FROM price_lists WHERE id=$1 AND active`, [id]);
  return rows[0] as { id: number } | undefined;
}

export async function list({ page, limit, q, active }: PageQuery & { active?: boolean }) {
  const where = `WHERE ($1::text IS NULL OR l.name ILIKE '%' || $1 || '%') AND ($2::boolean IS NULL OR l.active = $2)`;
  const params = [q || null, active ?? null];
  const [items, count] = await Promise.all([
    pool.query(
      `SELECT l.*, (SELECT COUNT(*) FROM prices pr WHERE pr.list_id = l.id)::int AS item_count
       FROM price_lists l ${where} ORDER BY l.name LIMIT $3 OFFSET $4`,
      [...params, limit, (page - 1) * limit],
    ),
    pool.query(`SELECT COUNT(*)::int AS count FROM price_lists l ${where}`, params),
  ]);
  return { items: items.rows, total: count.rows[0].count, page, limit };
}

export async function insert(input: PriceListInput) {
  const { rows } = await pool.query(`INSERT INTO price_lists (name, active) VALUES ($1,$2) RETURNING *`, [input.name, input.active]);
  return rows[0];
}

export async function update(id: number, input: PriceListInput) {
  const { rows } = await pool.query(`UPDATE price_lists SET name=$2, active=$3 WHERE id=$1 RETURNING *`, [id, input.name, input.active]);
  return rows[0];
}

export async function items(listId: number) {
  const { rows } = await pool.query(
    `SELECT pr.product_id, p.sku, p.name, pr.price, p.price AS base_price
     FROM prices pr JOIN products p ON p.id = pr.product_id
     WHERE pr.list_id=$1 ORDER BY p.name`,
    [listId],
  );
  return rows;
}

export async function forProduct(productId: number) {
  const { rows } = await pool.query(
    `SELECT l.id AS list_id, l.name AS list_name, l.active, pr.price
     FROM prices pr JOIN price_lists l ON l.id = pr.list_id
     WHERE pr.product_id=$1 ORDER BY l.name`,
    [productId],
  );
  return rows;
}

export async function upsertItem(listId: number, productId: number, price: number) {
  const product = await pool.query(`SELECT 1 FROM products WHERE id=$1`, [productId]);
  if (!product.rowCount) return null;
  const { rows } = await pool.query(
    `INSERT INTO prices (list_id, product_id, price) VALUES ($1,$2,$3)
     ON CONFLICT (list_id, product_id) DO UPDATE SET price = EXCLUDED.price
     RETURNING list_id, product_id, price`,
    [listId, productId, price],
  );
  return rows[0];
}

export async function removeItem(listId: number, productId: number) {
  const { rowCount } = await pool.query(`DELETE FROM prices WHERE list_id=$1 AND product_id=$2`, [listId, productId]);
  return Boolean(rowCount);
}
