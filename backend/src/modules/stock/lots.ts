import { pool, type Db } from "../../core/db.js";
import { conflict, type PageQuery } from "../../core/http.js";

export interface LotSlice {
  id: number;
  lot_code: string;
  expires_at: string | null;
  qty: number;
}

/** Earliest expiry first. Undated lots go last. Leftover qty stays unlotted. */
export async function consumeFefo(db: Db, warehouseId: number, productId: number, qty: number): Promise<LotSlice[]> {
  if (qty <= 0) return [];
  const { rows } = await db.query<{ id: number; lot_code: string; expires_at: string | null; qty: number }>(
    `SELECT id, lot_code, expires_at::text AS expires_at, qty
     FROM lots
     WHERE warehouse_id = $1 AND product_id = $2 AND qty > 0
     ORDER BY expires_at NULLS LAST, id
     FOR UPDATE`,
    [warehouseId, productId],
  );
  const slices: LotSlice[] = [];
  let left = qty;
  for (const lot of rows) {
    if (left <= 0) break;
    const take = Math.min(lot.qty, left);
    await db.query(`UPDATE lots SET qty = qty - $2 WHERE id = $1`, [lot.id, take]);
    slices.push({ id: lot.id, lot_code: lot.lot_code, expires_at: lot.expires_at, qty: take });
    left -= take;
  }
  return slices;
}

export function lotIdFor(slices: LotSlice[], qty: number) {
  return slices.length === 1 && slices[0].qty === qty ? slices[0].id : null;
}

export async function receive(
  db: Db,
  input: { warehouseId: number; productId: number; lotCode: string; expiresAt?: string | null; qty: number },
) {
  const { rows } = await db.query<{ id: number; expires_at: string | null }>(
    `SELECT id, expires_at::text AS expires_at FROM lots
     WHERE product_id = $1 AND warehouse_id = $2 AND lot_code = $3
     FOR UPDATE`,
    [input.productId, input.warehouseId, input.lotCode],
  );
  const existing = rows[0];
  if (existing?.expires_at && input.expiresAt && existing.expires_at !== input.expiresAt) {
    throw conflict("Bu partiya kodi boshqa muddat bilan yozilgan");
  }
  if (existing) {
    await db.query(`UPDATE lots SET qty = qty + $2, expires_at = COALESCE(expires_at, $3) WHERE id = $1`, [
      existing.id,
      input.qty,
      input.expiresAt ?? null,
    ]);
    return existing.id;
  }
  const inserted = await db.query<{ id: number }>(
    `INSERT INTO lots (product_id, warehouse_id, lot_code, expires_at, qty) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [input.productId, input.warehouseId, input.lotCode, input.expiresAt ?? null, input.qty],
  );
  return inserted.rows[0].id;
}

export async function listLots(q: PageQuery & { warehouse_id?: number; product_id?: number }) {
  const where = `WHERE l.qty > 0
    AND ($1::int IS NULL OR l.warehouse_id = $1)
    AND ($2::int IS NULL OR l.product_id = $2)
    AND ($3::text IS NULL OR p.name ILIKE '%' || $3 || '%' OR p.sku ILIKE '%' || $3 || '%' OR l.lot_code ILIKE '%' || $3 || '%')`;
  const params = [q.warehouse_id ?? null, q.product_id ?? null, q.q || null];
  const [items, count] = await Promise.all([
    pool.query(
      `SELECT l.id, l.product_id, l.warehouse_id, l.lot_code, l.expires_at::text AS expires_at, l.qty,
              p.name AS product_name, p.sku, w.name AS warehouse_name
       FROM lots l
       JOIN products p ON p.id = l.product_id
       JOIN warehouses w ON w.id = l.warehouse_id
       ${where}
       ORDER BY l.expires_at NULLS LAST, p.name, l.lot_code
       LIMIT $4 OFFSET $5`,
      [...params, q.limit, (q.page - 1) * q.limit],
    ),
    pool.query(
      `SELECT COUNT(*) FROM lots l JOIN products p ON p.id = l.product_id ${where}`,
      params,
    ),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page: q.page, limit: q.limit };
}

/** Replay movements up to the UTC calendar date. Does not read the stock table. */
export async function listAsOf(q: PageQuery & { date: string; warehouse_id?: number }) {
  const where = `WHERE ($2::int IS NULL OR x.warehouse_id = $2)
    AND ($3::text IS NULL OR p.name ILIKE '%' || $3 || '%' OR p.sku ILIKE '%' || $3 || '%')`;
  const from = `FROM (
       SELECT warehouse_id, product_id, SUM(qty)::int AS quantity
       FROM (
         SELECT warehouse_id, product_id,
                CASE type WHEN 'in' THEN quantity WHEN 'adjust' THEN quantity ELSE -quantity END AS qty
         FROM stock_movements
         WHERE (created_at AT TIME ZONE 'UTC')::date <= $1::date
         UNION ALL
         SELECT to_warehouse_id, product_id, quantity
         FROM stock_movements
         WHERE type = 'transfer' AND (created_at AT TIME ZONE 'UTC')::date <= $1::date
       ) m
       GROUP BY 1, 2
       HAVING SUM(qty) <> 0
     ) x
     JOIN products p ON p.id = x.product_id
     JOIN warehouses w ON w.id = x.warehouse_id`;
  const params = [q.date, q.warehouse_id ?? null, q.q || null];
  const [items, count] = await Promise.all([
    pool.query(
      `SELECT x.warehouse_id, x.product_id, x.quantity, p.name AS product_name, p.sku, w.name AS warehouse_name
       ${from} ${where}
       ORDER BY w.name, p.name
       LIMIT $4 OFFSET $5`,
      [...params, q.limit, (q.page - 1) * q.limit],
    ),
    pool.query(`SELECT COUNT(*) ${from} ${where}`, params),
  ]);
  return { date: q.date, items: items.rows, total: Number(count.rows[0].count), page: q.page, limit: q.limit };
}
