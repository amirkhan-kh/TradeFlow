import { pool, type Db } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export type TripStatus = "draft" | "on_route" | "done" | "cancelled";
export type StopStatus = "pending" | "done" | "failed";

export interface TripRow {
  id: number;
  number: string;
  trip_date: string;
  courier_id: number;
  vehicle: string | null;
  status: TripStatus;
  warehouse_id: number | null;
  notes: string | null;
  created_at: string;
}

export async function list({
  page,
  limit,
  q,
  status,
  date,
  courier_id,
}: PageQuery & { date?: string; courier_id?: number }) {
  const where = `WHERE ($1::text IS NULL OR t.number ILIKE '%' || $1 || '%' OR u.full_name ILIKE '%' || $1 || '%')
    AND ($2::text IS NULL OR t.status = $2)
    AND ($3::date IS NULL OR t.trip_date = $3::date)
    AND ($4::int IS NULL OR t.courier_id = $4)`;
  const params = [q || null, status || null, date || null, courier_id ?? null];
  const [items, count] = await Promise.all([
    pool.query(
      `SELECT t.*, u.full_name AS courier_name, w.name AS warehouse_name,
         (SELECT COUNT(*)::int FROM trip_stops s WHERE s.trip_id = t.id) AS stop_count,
         (SELECT COUNT(*)::int FROM trip_stops s WHERE s.trip_id = t.id AND s.status = 'pending') AS pending_stops
       FROM trips t
       JOIN users u ON u.id = t.courier_id
       LEFT JOIN warehouses w ON w.id = t.warehouse_id
       ${where}
       ORDER BY t.trip_date DESC, t.id DESC
       LIMIT $5 OFFSET $6`,
      [...params, limit, (page - 1) * limit],
    ),
    pool.query(`SELECT COUNT(*) FROM trips t JOIN users u ON u.id = t.courier_id ${where}`, params),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page, limit };
}

export async function get(id: number) {
  const { rows } = await pool.query(
    `SELECT t.*, u.full_name AS courier_name, w.name AS warehouse_name
     FROM trips t
     JOIN users u ON u.id = t.courier_id
     LEFT JOIN warehouses w ON w.id = t.warehouse_id
     WHERE t.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function lock(db: Db, id: number) {
  const { rows } = await db.query<TripRow>(`SELECT * FROM trips WHERE id=$1 FOR UPDATE`, [id]);
  return rows[0] ?? null;
}

export async function insert(
  db: Db,
  input: {
    trip_date: string;
    courier_id: number;
    vehicle?: string | null;
    warehouse_id?: number | null;
    notes?: string | null;
  },
) {
  const { rows } = await db.query(
    `WITH n AS (SELECT nextval('trips_id_seq') AS id)
     INSERT INTO trips (id, number, trip_date, courier_id, vehicle, warehouse_id, notes)
     SELECT n.id, 'TR-' || lpad(n.id::text, 6, '0'), $1::date, $2, $3, $4, $5 FROM n
     RETURNING *`,
    [input.trip_date, input.courier_id, input.vehicle ?? null, input.warehouse_id ?? null, input.notes ?? null],
  );
  return rows[0] as TripRow;
}

export async function updateMeta(
  db: Db,
  id: number,
  input: { vehicle?: string | null; warehouse_id?: number | null; notes?: string | null },
) {
  const { rows } = await db.query(
    `UPDATE trips SET
       vehicle = COALESCE($2, vehicle),
       warehouse_id = COALESCE($3, warehouse_id),
       notes = COALESCE($4, notes)
     WHERE id=$1 RETURNING *`,
    [id, input.vehicle ?? null, input.warehouse_id ?? null, input.notes ?? null],
  );
  return rows[0] as TripRow;
}

export async function setStatus(db: Db, id: number, status: TripStatus) {
  const { rows } = await db.query(`UPDATE trips SET status=$2 WHERE id=$1 RETURNING *`, [id, status]);
  return rows[0] as TripRow;
}

export async function listStops(db: Db | typeof pool, tripId: number) {
  const { rows } = await db.query(
    `SELECT s.*, d.status AS delivery_status, d.order_id, o.number AS order_number,
       c.name AS client_name, c.region, c.address, c.phone, c.lat AS client_lat, c.lng AS client_lng,
       t.name AS territory_name,
       (SELECT COALESCE(SUM(i.quantity * p.weight_kg),0) FROM order_items i JOIN products p ON p.id = i.product_id WHERE i.order_id = o.id) AS weight_kg
     FROM trip_stops s
     JOIN deliveries d ON d.id = s.delivery_id
     JOIN orders o ON o.id = d.order_id
     JOIN clients c ON c.id = o.client_id
     LEFT JOIN territories t ON t.id = c.territory_id
     WHERE s.trip_id = $1
     ORDER BY s.position`,
    [tripId],
  );
  return rows;
}

export async function lockStop(db: Db, tripId: number, stopId: number) {
  const { rows } = await db.query(
    `SELECT * FROM trip_stops WHERE id=$1 AND trip_id=$2 FOR UPDATE`,
    [stopId, tripId],
  );
  return rows[0] ?? null;
}

export async function findStopByClientRequest(clientRequestId: string, db: Db | typeof pool = pool) {
  const { rows } = await db.query(`SELECT * FROM trip_stops WHERE client_request_id=$1`, [clientRequestId]);
  return rows[0] ?? null;
}

export async function insertStops(db: Db, tripId: number, deliveryIds: number[], startPosition: number) {
  const inserted = [];
  let pos = startPosition;
  for (const deliveryId of deliveryIds) {
    const { rows } = await db.query(
      `INSERT INTO trip_stops (trip_id, position, delivery_id) VALUES ($1,$2,$3) RETURNING *`,
      [tripId, pos, deliveryId],
    );
    inserted.push(rows[0]);
    pos += 1;
  }
  return inserted;
}

export async function maxPosition(db: Db, tripId: number) {
  const { rows } = await db.query<{ max: number | null }>(
    `SELECT MAX(position) AS max FROM trip_stops WHERE trip_id=$1`,
    [tripId],
  );
  return Number(rows[0]?.max) || 0;
}

export async function deleteStop(db: Db, tripId: number, stopId: number) {
  const { rows } = await db.query(
    `DELETE FROM trip_stops WHERE id=$1 AND trip_id=$2 RETURNING *`,
    [stopId, tripId],
  );
  return rows[0] ?? null;
}

/** Compact positions to 1..n after delete/reorder. */
export async function renumber(db: Db, tripId: number) {
  await db.query(
    `WITH ordered AS (
       SELECT id, row_number() OVER (ORDER BY position, id) AS pos
       FROM trip_stops WHERE trip_id = $1
     )
     UPDATE trip_stops s SET position = ordered.pos FROM ordered WHERE s.id = ordered.id`,
    [tripId],
  );
}

export async function reorder(db: Db, tripId: number, stopIds: number[]) {
  // Two-phase to avoid UNIQUE(trip_id, position) collisions.
  await db.query(
    `UPDATE trip_stops SET position = position + 10000 WHERE trip_id = $1`,
    [tripId],
  );
  let pos = 1;
  for (const id of stopIds) {
    await db.query(`UPDATE trip_stops SET position = $3 WHERE id = $1 AND trip_id = $2`, [id, tripId, pos]);
    pos += 1;
  }
}

export async function setStopStatus(
  db: Db,
  stopId: number,
  status: StopStatus,
  note?: string | null,
  clientRequestId?: string | null,
) {
  const { rows } = await db.query(
    `UPDATE trip_stops SET status=$2, note=COALESCE($3, note),
       client_request_id = COALESCE($4, client_request_id)
     WHERE id=$1 RETURNING *`,
    [stopId, status, note ?? null, clientRequestId ?? null],
  );
  return rows[0];
}

export async function countPendingStops(db: Db, tripId: number) {
  const { rows } = await db.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM trip_stops WHERE trip_id=$1 AND status='pending'`,
    [tripId],
  );
  return rows[0]?.n ?? 0;
}

export async function deliveryBusy(db: Db, deliveryId: number, excludeTripId?: number) {
  const { rows } = await db.query(
    `SELECT s.id FROM trip_stops s
     JOIN trips t ON t.id = s.trip_id
     WHERE s.delivery_id = $1
       AND t.status IN ('draft', 'on_route')
       AND ($2::int IS NULL OR t.id <> $2)
     LIMIT 1`,
    [deliveryId, excludeTripId ?? null],
  );
  return Boolean(rows[0]);
}

export async function warehousePoint(db: Db | typeof pool, id: number) {
  const { rows } = await db.query<{ lat: number | null; lng: number | null }>(
    `SELECT lat, lng FROM warehouses WHERE id=$1`,
    [id],
  );
  return rows[0] ?? null;
}

export async function getDelivery(db: Db, deliveryId: number) {
  const { rows } = await db.query(
    `SELECT d.*, o.status AS order_status, o.number AS order_number
     FROM deliveries d JOIN orders o ON o.id = d.order_id WHERE d.id = $1 FOR UPDATE OF d`,
    [deliveryId],
  );
  return rows[0] ?? null;
}
