import { pool, type Db } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export type DocType = "receipt" | "writeoff" | "adjustment" | "supplier_return";
export type DocStatus = "draft" | "confirmed" | "cancelled";

export interface DocRow {
  id: number;
  number: string;
  type: DocType;
  status: DocStatus;
  warehouse_id: number;
  note: string | null;
  created_by: number | null;
  supplier_id: number | null;
}

export async function list({
  page,
  limit,
  q,
  status,
  type,
  supplier_id,
}: PageQuery & { type?: string; supplier_id?: number }) {
  const where = `WHERE ($1::text IS NULL OR d.number ILIKE '%' || $1 || '%' OR w.name ILIKE '%' || $1 || '%' OR d.note ILIKE '%' || $1 || '%' OR s.name ILIKE '%' || $1 || '%')
    AND ($2::text IS NULL OR d.status = $2)
    AND ($3::text IS NULL OR d.type = $3)
    AND ($4::int IS NULL OR d.supplier_id = $4)`;
  const params = [q || null, status || null, type || null, supplier_id ?? null];
  const [items, count] = await Promise.all([
    pool.query(
      `SELECT d.*, w.name AS warehouse_name, u.full_name AS created_by_name, s.name AS supplier_name,
         (SELECT COUNT(*)::int FROM warehouse_doc_lines l WHERE l.doc_id = d.id) AS line_count
       FROM warehouse_docs d
       JOIN warehouses w ON w.id = d.warehouse_id
       LEFT JOIN users u ON u.id = d.created_by
       LEFT JOIN suppliers s ON s.id = d.supplier_id
       ${where}
       ORDER BY d.created_at DESC, d.id DESC
       LIMIT $5 OFFSET $6`,
      [...params, limit, (page - 1) * limit],
    ),
    pool.query(
      `SELECT COUNT(*) FROM warehouse_docs d
       JOIN warehouses w ON w.id = d.warehouse_id
       LEFT JOIN suppliers s ON s.id = d.supplier_id
       ${where}`,
      params,
    ),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page, limit };
}

export async function lock(db: Db, id: number) {
  const { rows } = await db.query<DocRow>(`SELECT * FROM warehouse_docs WHERE id=$1 FOR UPDATE`, [id]);
  return rows[0] ?? null;
}

export async function insert(
  db: Db,
  input: { type: DocType; warehouse_id: number; note?: string | null; created_by: number; supplier_id?: number | null },
) {
  const { rows } = await db.query<DocRow>(
    `WITH n AS (SELECT nextval('warehouse_docs_id_seq') AS id)
     INSERT INTO warehouse_docs (id, number, type, warehouse_id, note, created_by, supplier_id)
     SELECT n.id, 'WD-' || lpad(n.id::text, 6, '0'), $1, $2, $3, $4, $5 FROM n
     RETURNING *`,
    [input.type, input.warehouse_id, input.note ?? null, input.created_by, input.supplier_id ?? null],
  );
  return rows[0];
}

export async function lines(db: Db | typeof pool, docId: number) {
  const { rows } = await db.query(
    `SELECT l.id, l.product_id, l.qty, l.lot_code, l.expires_at::text AS expires_at,
            p.name AS product_name, p.sku, p.unit
     FROM warehouse_doc_lines l JOIN products p ON p.id = l.product_id
     WHERE l.doc_id = $1 ORDER BY l.id`,
    [docId],
  );
  return rows as {
    id: number;
    product_id: number;
    qty: number;
    lot_code: string | null;
    expires_at: string | null;
    product_name: string;
    sku: string;
    unit: string;
  }[];
}

export async function upsertLine(
  db: Db,
  docId: number,
  line: { product_id: number; qty: number; lot_code?: string | null; expires_at?: string | null },
) {
  const { rows } = await db.query(
    `INSERT INTO warehouse_doc_lines (doc_id, product_id, qty, lot_code, expires_at) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (doc_id, product_id) DO UPDATE
       SET qty = EXCLUDED.qty, lot_code = EXCLUDED.lot_code, expires_at = EXCLUDED.expires_at
     RETURNING *`,
    [docId, line.product_id, line.qty, line.lot_code ?? null, line.expires_at ?? null],
  );
  return rows[0];
}

export async function deleteLine(db: Db, docId: number, lineId: number) {
  const { rows } = await db.query(
    `DELETE FROM warehouse_doc_lines WHERE id=$1 AND doc_id=$2 RETURNING id`,
    [lineId, docId],
  );
  return rows[0] ?? null;
}

export async function setNote(db: Db, id: number, note: string | null) {
  await db.query(`UPDATE warehouse_docs SET note=$2 WHERE id=$1`, [id, note]);
}

export async function setStatus(db: Db, id: number, status: DocStatus, confirmed: boolean) {
  await db.query(
    `UPDATE warehouse_docs SET status=$2, confirmed_at=CASE WHEN $3 THEN now() ELSE confirmed_at END WHERE id=$1`,
    [id, status, confirmed],
  );
}

export async function activeProduct(db: Db, productId: number) {
  const { rows } = await db.query(`SELECT id FROM products WHERE id=$1 AND active`, [productId]);
  return Boolean(rows[0]);
}
