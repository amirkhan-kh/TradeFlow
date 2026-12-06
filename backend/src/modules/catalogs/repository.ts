import { pool } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export type CatalogKey =
  | "product-categories"
  | "client-channels"
  | "refusal-reasons"
  | "return-reasons"
  | "photo-report-categories"
  | "units";

export const CATALOGS: Record<
  CatalogKey,
  { table: string; hasKind: boolean; label: string }
> = {
  "product-categories": { table: "product_categories", hasKind: false, label: "Mahsulot kategoriyasi" },
  "client-channels": { table: "client_channels", hasKind: false, label: "Mijoz kanali" },
  "refusal-reasons": { table: "refusal_reasons", hasKind: true, label: "Rad sababi" },
  "return-reasons": { table: "return_reasons", hasKind: false, label: "Qaytarish sababi" },
  "photo-report-categories": { table: "photo_report_categories", hasKind: false, label: "Foto hisobot turi" },
  units: { table: "units", hasKind: false, label: "O'lchov birligi" },
};

export function isCatalogKey(v: string): v is CatalogKey {
  return v in CATALOGS;
}

export interface CatalogInput {
  name: string;
  active: boolean;
  kind?: "order" | "delivery" | "visit" | null;
  factor?: number;
}

export async function list(key: CatalogKey, { page, limit, q, active, kind }: PageQuery & { active?: boolean; kind?: string }) {
  const { table, hasKind } = CATALOGS[key];
  const where = `WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%')
    AND ($2::boolean IS NULL OR active = $2)
    AND ($3::text IS NULL OR ${hasKind ? "kind = $3" : "TRUE"})`;
  const params = [q || null, active ?? null, hasKind ? kind || null : null];
  const [items, count] = await Promise.all([
    pool.query(`SELECT * FROM ${table} ${where} ORDER BY name LIMIT $4 OFFSET $5`, [...params, limit, (page - 1) * limit]),
    pool.query(`SELECT COUNT(*) FROM ${table} ${where}`, params),
  ]);
  return { items: items.rows, total: count.rows[0].count, page, limit };
}

export async function get(key: CatalogKey, id: number) {
  const { table } = CATALOGS[key];
  const { rows } = await pool.query(`SELECT * FROM ${table} WHERE id=$1`, [id]);
  return rows[0];
}

export async function insert(key: CatalogKey, input: CatalogInput) {
  const meta = CATALOGS[key];
  if (meta.hasKind) {
    const { rows } = await pool.query(
      `INSERT INTO ${meta.table} (name, kind, active) VALUES ($1,$2,$3) RETURNING *`,
      [input.name, input.kind, input.active],
    );
    return rows[0];
  }
  if (key === "units") {
    const { rows } = await pool.query(`INSERT INTO units (name, active, factor) VALUES ($1,$2,$3) RETURNING *`, [
      input.name,
      input.active,
      input.factor ?? 1,
    ]);
    return rows[0];
  }
  const { rows } = await pool.query(`INSERT INTO ${meta.table} (name, active) VALUES ($1,$2) RETURNING *`, [input.name, input.active]);
  return rows[0];
}

export async function update(key: CatalogKey, id: number, input: CatalogInput) {
  const meta = CATALOGS[key];
  if (meta.hasKind) {
    const { rows } = await pool.query(
      `UPDATE ${meta.table} SET name=$2, kind=$3, active=$4 WHERE id=$1 RETURNING *`,
      [id, input.name, input.kind, input.active],
    );
    return rows[0];
  }
  if (key === "units") {
    const { rows } = await pool.query(`UPDATE units SET name=$2, active=$3, factor=$4 WHERE id=$1 RETURNING *`, [
      id,
      input.name,
      input.active,
      input.factor ?? 1,
    ]);
    return rows[0];
  }
  const { rows } = await pool.query(`UPDATE ${meta.table} SET name=$2, active=$3 WHERE id=$1 RETURNING *`, [id, input.name, input.active]);
  return rows[0];
}

export async function activeProductCategoryName(id: number): Promise<string | null> {
  const { rows } = await pool.query<{ name: string }>(`SELECT name FROM product_categories WHERE id=$1 AND active`, [id]);
  return rows[0]?.name ?? null;
}

export async function activeUnitName(name: string): Promise<string | null> {
  const { rows } = await pool.query<{ name: string }>(`SELECT name FROM units WHERE name=$1 AND active`, [name]);
  return rows[0]?.name ?? null;
}

export async function activeChannelName(id: number): Promise<string | null> {
  const { rows } = await pool.query<{ name: string }>(`SELECT name FROM client_channels WHERE id=$1 AND active`, [id]);
  return rows[0]?.name ?? null;
}
