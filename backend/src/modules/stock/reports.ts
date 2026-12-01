import { pool } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";
import { translate, type Lang } from "../../core/i18n.js";

/** Stable dataset ids for the 2.3 / 6.5d pivot builder. Do not rename. */
export const PIVOT_DATASETS = ["stock_material", "stock_value"] as const;

export interface ReportFilter {
  warehouse_id?: number;
  q?: string;
}

export interface MaterialQuery extends ReportFilter {
  from: string;
  to: string;
}

interface MaterialRow {
  warehouse_id: number;
  product_id: number;
  product_name: string;
  sku: string;
  warehouse_name: string;
  qty_in: number;
  qty_out: number;
  qty_transfer_in: number;
  qty_transfer_out: number;
  qty_adjust: number;
  net: number;
}

interface ValueRow {
  warehouse_id: number;
  product_id: number;
  product_name: string;
  sku: string;
  warehouse_name: string;
  quantity: number;
  cost: string;
  value: string;
}

const MATERIAL_FROM = `FROM (
       SELECT warehouse_id, product_id,
              SUM(qty_in)::int AS qty_in,
              SUM(qty_out)::int AS qty_out,
              SUM(qty_transfer_in)::int AS qty_transfer_in,
              SUM(qty_transfer_out)::int AS qty_transfer_out,
              SUM(qty_adjust)::int AS qty_adjust,
              SUM(qty_in - qty_out + qty_transfer_in - qty_transfer_out + qty_adjust)::int AS net
       FROM (
         SELECT warehouse_id, product_id,
                CASE WHEN type = 'in' THEN quantity ELSE 0 END AS qty_in,
                CASE WHEN type = 'out' THEN quantity ELSE 0 END AS qty_out,
                0 AS qty_transfer_in,
                CASE WHEN type = 'transfer' THEN quantity ELSE 0 END AS qty_transfer_out,
                CASE WHEN type = 'adjust' THEN quantity ELSE 0 END AS qty_adjust
         FROM stock_movements
         WHERE (created_at AT TIME ZONE 'UTC')::date BETWEEN $1::date AND $2::date
         UNION ALL
         SELECT to_warehouse_id, product_id, 0, 0, quantity, 0, 0
         FROM stock_movements
         WHERE type = 'transfer'
           AND to_warehouse_id IS NOT NULL
           AND (created_at AT TIME ZONE 'UTC')::date BETWEEN $1::date AND $2::date
       ) line
       GROUP BY 1, 2
       HAVING SUM(qty_in) <> 0 OR SUM(qty_out) <> 0 OR SUM(qty_transfer_in) <> 0
           OR SUM(qty_transfer_out) <> 0 OR SUM(qty_adjust) <> 0
     ) x
     JOIN products p ON p.id = x.product_id
     JOIN warehouses w ON w.id = x.warehouse_id`;

const MATERIAL_WHERE = `WHERE ($3::int IS NULL OR x.warehouse_id = $3)
    AND ($4::text IS NULL OR p.name ILIKE '%' || $4 || '%' OR p.sku ILIKE '%' || $4 || '%')`;

const MATERIAL_COLS = `x.warehouse_id, x.product_id, x.qty_in, x.qty_out, x.qty_transfer_in, x.qty_transfer_out, x.qty_adjust, x.net,
              p.name AS product_name, p.sku, w.name AS warehouse_name`;

const VALUE_FROM = `FROM stock s
     JOIN products p ON p.id = s.product_id
     JOIN warehouses w ON w.id = s.warehouse_id`;

const VALUE_WHERE = `WHERE s.quantity <> 0
    AND ($1::int IS NULL OR s.warehouse_id = $1)
    AND ($2::text IS NULL OR p.name ILIKE '%' || $2 || '%' OR p.sku ILIKE '%' || $2 || '%')`;

function materialParams(q: MaterialQuery) {
  return [q.from, q.to, q.warehouse_id ?? null, q.q || null];
}

function valueParams(q: ReportFilter) {
  return [q.warehouse_id ?? null, q.q || null];
}

const emptyMaterial = {
  qty_in: 0,
  qty_out: 0,
  qty_transfer_in: 0,
  qty_transfer_out: 0,
  qty_adjust: 0,
  net: 0,
};

export async function listMaterial(q: PageQuery & MaterialQuery) {
  const params = materialParams(q);
  const [items, count, totals] = await Promise.all([
    pool.query<MaterialRow>(
      `SELECT ${MATERIAL_COLS}
       ${MATERIAL_FROM} ${MATERIAL_WHERE}
       ORDER BY w.name, p.name
       LIMIT $5 OFFSET $6`,
      [...params, q.limit, (q.page - 1) * q.limit],
    ),
    pool.query(`SELECT COUNT(*) ${MATERIAL_FROM} ${MATERIAL_WHERE}`, params),
    pool.query(
      `SELECT COALESCE(SUM(x.qty_in),0)::int AS qty_in,
              COALESCE(SUM(x.qty_out),0)::int AS qty_out,
              COALESCE(SUM(x.qty_transfer_in),0)::int AS qty_transfer_in,
              COALESCE(SUM(x.qty_transfer_out),0)::int AS qty_transfer_out,
              COALESCE(SUM(x.qty_adjust),0)::int AS qty_adjust,
              COALESCE(SUM(x.net),0)::int AS net
       ${MATERIAL_FROM} ${MATERIAL_WHERE}`,
      params,
    ),
  ]);
  return {
    dataset: "stock_material" as const,
    from: q.from,
    to: q.to,
    items: items.rows,
    totals: totals.rows[0] ?? emptyMaterial,
    total: Number(count.rows[0].count),
    page: q.page,
    limit: q.limit,
  };
}

export async function listValue(q: PageQuery & ReportFilter) {
  const params = valueParams(q);
  const [items, count, totals] = await Promise.all([
    pool.query<ValueRow>(
      `SELECT s.warehouse_id, s.product_id, s.quantity, p.cost, (s.quantity * p.cost) AS value,
              p.name AS product_name, p.sku, w.name AS warehouse_name
       ${VALUE_FROM} ${VALUE_WHERE}
       ORDER BY w.name, p.name
       LIMIT $3 OFFSET $4`,
      [...params, q.limit, (q.page - 1) * q.limit],
    ),
    pool.query(`SELECT COUNT(*) ${VALUE_FROM} ${VALUE_WHERE}`, params),
    pool.query(
      `SELECT COALESCE(SUM(s.quantity),0)::int AS quantity,
              COALESCE(SUM(s.quantity * p.cost),0) AS value
       ${VALUE_FROM} ${VALUE_WHERE}`,
      params,
    ),
  ]);
  return {
    dataset: "stock_value" as const,
    items: items.rows,
    totals: totals.rows[0] ?? { quantity: 0, value: "0" },
    total: Number(count.rows[0].count),
    page: q.page,
    limit: q.limit,
  };
}

function csvCell(value: string | number | null | undefined) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv(headers: string[], rows: (string | number | null)[][]) {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

function money(value: string | number) {
  return Number(value).toFixed(2);
}

export async function materialCsv(q: MaterialQuery, lang: Lang) {
  const { rows } = await pool.query<MaterialRow>(
    `SELECT ${MATERIAL_COLS} ${MATERIAL_FROM} ${MATERIAL_WHERE} ORDER BY w.name, p.name`,
    materialParams(q),
  );
  const head = ["Tovar", "SKU", "Ombor", "Kirim", "Chiqim", "Ko'chirish kirim", "Ko'chirish chiqim", "Tuzatish", "Sof"].map((key) =>
    key === "SKU" ? key : translate(lang, key),
  );
  return toCsv(
    head,
    rows.map((row) => [
      row.product_name,
      row.sku,
      row.warehouse_name,
      row.qty_in,
      row.qty_out,
      row.qty_transfer_in,
      row.qty_transfer_out,
      row.qty_adjust,
      row.net,
    ]),
  );
}

export async function valueCsv(q: ReportFilter, lang: Lang) {
  const { rows } = await pool.query<ValueRow>(
    `SELECT s.warehouse_id, s.product_id, s.quantity, p.cost, (s.quantity * p.cost) AS value,
            p.name AS product_name, p.sku, w.name AS warehouse_name
     ${VALUE_FROM} ${VALUE_WHERE}
     ORDER BY w.name, p.name`,
    valueParams(q),
  );
  const head = ["Tovar", "SKU", "Ombor", "Miqdor", "Tannarx", "Qiymat"].map((key) => (key === "SKU" ? key : translate(lang, key)));
  return toCsv(
    head,
    rows.map((row) => [row.product_name, row.sku, row.warehouse_name, row.quantity, money(row.cost), money(row.value)]),
  );
}
