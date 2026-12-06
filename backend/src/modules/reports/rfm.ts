import { pool } from "../../core/db.js";
import { translate, type Lang } from "../../core/i18n.js";
import type { PageQuery } from "../../core/http.js";

/**
 * Scores use the window end (`to`), not today.
 * Recency is days since the last shipped sale: 0–7 → 5, 8–30 → 4, 31–90 → 3, 91–180 → 2, else 1.
 * Frequency is the sale count: 1 → 1, 2 → 3, 3+ → 5.
 * Monetary is the sum of those sale totals: under 100000 → 1, under 1000000 → 3, else 5.
 * Segment: recent and repeat and enough money → champion; recent and a single score → new;
 * cold and repeat → risk; cold → sleeping; otherwise regular.
 * Shelf returns and exchanges are not purchases. A restock movement is not a ship date.
 */

export type RfmSegment = "champion" | "new" | "risk" | "sleeping" | "regular";

export interface RfmRow {
  client_id: number;
  client_name: string;
  recency_days: number;
  frequency: number;
  monetary: number;
  r: number;
  f: number;
  m: number;
  segment: RfmSegment;
}

const SEGMENT_KEY: Record<RfmSegment, string> = {
  champion: "Sodiq",
  new: "Yangi",
  risk: "Xavfda",
  sleeping: "Uxlayotgan",
  regular: "Oddiy",
};

const SCORED = `WITH orders_in_window AS (
  SELECT o.id, o.client_id, o.total,
         MAX((m.created_at AT TIME ZONE 'UTC')::date) AS ship_on
  FROM stock_movements m
  JOIN orders o ON o.number = m.reference
  WHERE o.status IN ('shipped', 'delivered')
    AND o.type = 'sale'
    AND m.type IN ('in', 'out')
    AND COALESCE(m.idempotency_key, '') NOT LIKE 'restock:%'
    AND m.created_at >= ($1::date::timestamp AT TIME ZONE 'UTC')
    AND m.created_at < (($2::date + 1)::timestamp AT TIME ZONE 'UTC')
  GROUP BY o.id, o.client_id, o.total
),
per_client AS (
  SELECT client_id,
         COUNT(*)::int AS frequency,
         ROUND(SUM(total)::numeric, 2) AS monetary,
         MAX(ship_on) AS last_on
  FROM orders_in_window
  WHERE ship_on IS NOT NULL
  GROUP BY client_id
),
scored AS (
  SELECT c.id AS client_id, c.name AS client_name,
         ($2::date - p.last_on)::int AS recency_days,
         p.frequency,
         p.monetary,
         CASE WHEN ($2::date - p.last_on) <= 7 THEN 5
              WHEN ($2::date - p.last_on) <= 30 THEN 4
              WHEN ($2::date - p.last_on) <= 90 THEN 3
              WHEN ($2::date - p.last_on) <= 180 THEN 2
              ELSE 1 END AS r,
         CASE WHEN p.frequency >= 3 THEN 5 WHEN p.frequency = 2 THEN 3 ELSE 1 END AS f,
         CASE WHEN p.monetary >= 1000000 THEN 5 WHEN p.monetary >= 100000 THEN 3 ELSE 1 END AS m
  FROM per_client p
  JOIN clients c ON c.id = p.client_id
  WHERE ($3::text IS NULL OR c.name ILIKE '%' || $3 || '%')
)
SELECT client_id, client_name, recency_days, frequency, monetary, r, f, m,
       CASE WHEN r >= 4 AND f >= 3 AND m >= 3 THEN 'champion'
            WHEN r >= 4 AND f = 1 THEN 'new'
            WHEN r <= 2 AND f >= 3 THEN 'risk'
            WHEN r <= 2 THEN 'sleeping'
            ELSE 'regular' END AS segment
FROM scored`;

function csvCell(value: string | number | null | undefined) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export async function list({ from, to, q, page, limit }: PageQuery & { from: string; to: string }) {
  const params = [from, to, q || null];
  const [items, count] = await Promise.all([
    pool.query<RfmRow>(`${SCORED} ORDER BY monetary DESC, client_name LIMIT $4 OFFSET $5`, [...params, limit, (page - 1) * limit]),
    pool.query(`SELECT COUNT(*) FROM (${SCORED}) scored_rows`, params),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page, limit, from, to };
}

export async function csv(from: string, to: string, q: string | undefined, lang: Lang) {
  const report = await list({ from, to, q, page: 1, limit: 5000 });
  const head = ["Mijoz", "Oxirgi xarid", "Chastota", "Summa", "R", "F", "M", "Segment"].map((key) => translate(lang, key));
  const lines = report.items.map((row) =>
    [row.client_name, row.recency_days, row.frequency, Number(row.monetary).toFixed(2), row.r, row.f, row.m, translate(lang, SEGMENT_KEY[row.segment])].map(csvCell).join(","),
  );
  return `\uFEFF${[head.map(csvCell).join(","), ...lines].join("\r\n")}\r\n`;
}
