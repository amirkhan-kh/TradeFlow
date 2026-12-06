import { pool, type Db } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export type OrderStatus = "new" | "confirmed" | "shipped" | "delivered" | "cancelled" | "returned";
export type OrderType = "sale" | "shelf_return" | "exchange";
export type LineKind = "sale" | "return" | "replace" | "bonus";

export interface OrderRow {
  id: number;
  number: string;
  client_id: number;
  agent_id: number | null;
  warehouse_id: number;
  status: OrderStatus;
  type: OrderType;
  return_reason_id: number | null;
  subtotal: number;
  discount_pct: number;
  bonus_discount_pct: number;
  partner_id: number | null;
  client_request_id: string | null;
  total: number;
}

export interface ItemRow {
  product_id: number;
  quantity: number;
  price: number;
  line_kind?: LineKind;
  entered_qty?: number | null;
  unit_name?: string | null;
}

export async function list({
  page,
  limit,
  q,
  status,
  territory_id,
  type,
  from_phone,
  agent_id,
}: PageQuery & { territory_id?: number; type?: OrderType; from_phone?: boolean; agent_id?: number }) {
  const where = `WHERE ($1::text IS NULL OR o.number ILIKE '%' || $1 || '%' OR c.name ILIKE '%' || $1 || '%')
    AND ($2::text IS NULL OR o.status = $2)
    AND ($3::int IS NULL OR c.territory_id = $3)
    AND ($4::text IS NULL OR o.type = $4)
    AND ($5::boolean IS NOT TRUE OR o.client_request_id IS NOT NULL)
    AND ($6::int IS NULL OR o.agent_id = $6)`;
  const params = [q || null, status || null, territory_id ?? null, type ?? null, from_phone ?? null, agent_id ?? null];
  const [items, count, counts] = await Promise.all([
    pool.query(
      `SELECT o.*, c.name AS client_name, c.region, t.name AS territory_name,
        u.full_name AS agent_name, w.name AS warehouse_name, pa.name AS partner_name,
        (SELECT COUNT(*) FROM order_items i WHERE i.order_id = o.id)::int AS items_count
       FROM orders o JOIN clients c ON c.id = o.client_id
       JOIN warehouses w ON w.id = o.warehouse_id
       LEFT JOIN users u ON u.id = o.agent_id
       LEFT JOIN partners pa ON pa.id = o.partner_id
       LEFT JOIN territories t ON t.id = c.territory_id
       ${where} ORDER BY o.created_at DESC LIMIT $7 OFFSET $8`,
      [...params, limit, (page - 1) * limit],
    ),
    pool.query(`SELECT COUNT(*) FROM orders o JOIN clients c ON c.id = o.client_id ${where}`, params),
    pool.query<{ status: string; count: number }>(`SELECT status, COUNT(*) FROM orders GROUP BY status`),
  ]);
  return {
    items: items.rows,
    total: count.rows[0].count,
    page,
    limit,
    counts: Object.fromEntries(counts.rows.map((r) => [r.status, r.count])),
  };
}

export async function get(id: number) {
  const { rows } = await pool.query(
    `SELECT o.*, c.name AS client_name, c.phone AS client_phone, c.address AS client_address, c.balance AS client_balance,
       u.full_name AS agent_name, w.name AS warehouse_name, rr.name AS return_reason_name,
       pa.name AS partner_name,
       d.status AS delivery_status, d.vehicle, cu.full_name AS courier_name
     FROM orders o JOIN clients c ON c.id = o.client_id
     JOIN warehouses w ON w.id = o.warehouse_id
     LEFT JOIN users u ON u.id = o.agent_id
     LEFT JOIN partners pa ON pa.id = o.partner_id
     LEFT JOIN return_reasons rr ON rr.id = o.return_reason_id
     LEFT JOIN deliveries d ON d.order_id = o.id
     LEFT JOIN users cu ON cu.id = d.courier_id
     WHERE o.id=$1`,
    [id],
  );
  if (!rows[0]) return undefined;
  const items = await pool.query(
    `SELECT i.*, p.name AS product_name, p.sku, p.unit FROM order_items i JOIN products p ON p.id = i.product_id
     WHERE i.order_id=$1 ORDER BY i.id`,
    [id],
  );
  return { ...rows[0], items: items.rows };
}

export async function findByNumber(number: string) {
  const { rows } = await pool.query<{ id: number; status: OrderStatus; type: OrderType }>(
    `SELECT id, status, type FROM orders WHERE number = $1`,
    [number],
  );
  return rows[0];
}

export async function findIdByClientRequest(clientRequestId: string, db: Db = pool) {
  const { rows } = await db.query<{ id: number }>(`SELECT id FROM orders WHERE client_request_id=$1`, [clientRequestId]);
  return rows[0]?.id ?? null;
}

export async function lock(db: Db, id: number) {
  const { rows } = await db.query<OrderRow>(`SELECT * FROM orders WHERE id=$1 FOR UPDATE`, [id]);
  return rows[0];
}

export async function items(db: Db, orderId: number) {
  const { rows } = await db.query<ItemRow>(
    `SELECT product_id, quantity, price, line_kind, entered_qty, unit_name FROM order_items WHERE order_id=$1`,
    [orderId],
  );
  return rows;
}

export async function insert(
  db: Db,
  o: Omit<OrderRow, "id" | "number" | "status" | "type" | "return_reason_id" | "bonus_discount_pct" | "partner_id" | "client_request_id"> & {
    status?: OrderStatus;
    type?: OrderType;
    return_reason_id?: number | null;
    bonus_discount_pct?: number;
    partner_id?: number | null;
    client_request_id?: string | null;
    note?: string | null;
    created_at?: Date;
  },
  lines: ItemRow[],
) {
  const { rows } = await db.query<OrderRow>(
    `WITH n AS (SELECT nextval('orders_id_seq') AS id)
     INSERT INTO orders (id, number, client_id, agent_id, warehouse_id, status, type, return_reason_id, subtotal, discount_pct, bonus_discount_pct, total, partner_id, client_request_id, note, created_at, updated_at)
     SELECT n.id, 'TF-' || lpad(n.id::text, 6, '0'), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, COALESCE($14, now()), COALESCE($14, now()) FROM n
     RETURNING *`,
    [
      o.client_id,
      o.agent_id,
      o.warehouse_id,
      o.status ?? "new",
      o.type ?? "sale",
      o.return_reason_id ?? null,
      o.subtotal,
      o.discount_pct,
      o.bonus_discount_pct ?? 0,
      o.total,
      o.partner_id ?? null,
      o.client_request_id ?? null,
      o.note ?? null,
      o.created_at ?? null,
    ],
  );
  const order = rows[0];
  for (const l of lines) {
    await db.query(
      `INSERT INTO order_items (order_id, product_id, quantity, price, line_kind, entered_qty, unit_name) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [order.id, l.product_id, l.quantity, l.price, l.line_kind ?? "sale", l.entered_qty ?? null, l.unit_name ?? null],
    );
  }
  return order;
}

export async function insertItem(db: Db, orderId: number, line: ItemRow) {
  await db.query(
    `INSERT INTO order_items (order_id, product_id, quantity, price, line_kind, entered_qty, unit_name) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [orderId, line.product_id, line.quantity, line.price, line.line_kind ?? "sale", line.entered_qty ?? null, line.unit_name ?? null],
  );
}

export async function setBonus(db: Db, id: number, bonusDiscountPct: number, subtotal: number, total: number) {
  await db.query(`UPDATE orders SET bonus_discount_pct=$2, subtotal=$3, total=$4, updated_at=now() WHERE id=$1`, [
    id,
    bonusDiscountPct,
    subtotal,
    total,
  ]);
}

export async function setPartner(db: Db, id: number, partnerId: number | null) {
  await db.query(`UPDATE orders SET partner_id=$2, updated_at=now() WHERE id=$1`, [id, partnerId]);
}

export async function setStatus(db: Db, id: number, status: OrderStatus, at?: Date) {
  await db.query(`UPDATE orders SET status=$2, updated_at=COALESCE($3, now()) WHERE id=$1`, [id, status, at ?? null]);
}
