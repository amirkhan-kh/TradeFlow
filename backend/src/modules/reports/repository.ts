import { pool } from "../../core/db.js";
import { translate, type Lang } from "../../core/i18n.js";

/**
 * Same ship window as the rough P&L: the order counts on the day it was shipped.
 * Delivery does not move it. A failed-delivery restock is not a sale.
 */
const SOLD = `o.status IN ('shipped','delivered')
  AND EXISTS (
    SELECT 1 FROM stock_movements m
    WHERE m.reference = o.number
      AND m.type IN ('in','out')
      AND COALESCE(m.idempotency_key, '') NOT LIKE 'restock:%'
      AND (m.created_at AT TIME ZONE 'UTC')::date BETWEEN $1::date AND $2::date
  )`;

const LINE_SALES = `CASE
  WHEN o.type = 'shelf_return' THEN -i.quantity * i.price * (1 - o.discount_pct / 100.0)
  WHEN o.type = 'exchange' AND i.line_kind = 'return' THEN -i.quantity * i.price
  WHEN o.type = 'exchange' THEN i.quantity * i.price * (1 - o.discount_pct / 100.0)
  ELSE i.quantity * i.price * (1 - (o.discount_pct + o.bonus_discount_pct) / 100.0)
END`;

export interface DebtRow {
  territory_id: number | null;
  territory_name: string | null;
  clients: number;
  debtors: number;
  balance: number;
}

export interface TerritorySalesRow {
  territory_id: number | null;
  territory_name: string | null;
  okb: number;
  akb: number;
  sales: number;
}

export interface NamedSalesRow {
  name: string | null;
  sales: number;
}

function csvCell(value: string | number | null | undefined) {
  const text = value == null ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function toCsv(headers: string[], rows: (string | number | null)[][]) {
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(","));
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

const money = (value: number) => Number(value).toFixed(2);

export async function debts() {
  const { rows } = await pool.query<DebtRow>(
    `SELECT t.id AS territory_id, t.name AS territory_name,
            COUNT(c.id)::int AS clients,
            COUNT(*) FILTER (WHERE c.balance > 0)::int AS debtors,
            COALESCE(ROUND(SUM(c.balance)::numeric, 2), 0) AS balance
     FROM clients c
     LEFT JOIN territories t ON t.id = c.territory_id
     GROUP BY t.id, t.name
     ORDER BY balance DESC, t.name`,
  );
  const totals = rows.reduce(
    (sum, row) => ({
      clients: sum.clients + row.clients,
      debtors: sum.debtors + row.debtors,
      balance: Math.round((sum.balance + Number(row.balance)) * 100) / 100,
    }),
    { clients: 0, debtors: 0, balance: 0 },
  );
  return { dataset: "debts_territory" as const, items: rows, totals };
}

export async function debtsCsv(lang: Lang) {
  const { items } = await debts();
  const head = ["Hudud", "Mijozlar", "Qarzdorlar", "Qarz"].map((key) => translate(lang, key));
  return toCsv(
    head,
    items.map((row) => [row.territory_name ?? translate(lang, "Hududsiz"), row.clients, row.debtors, money(row.balance)]),
  );
}

export async function sales(from: string, to: string) {
  const [territories, categories, channels] = await Promise.all([
    pool.query<TerritorySalesRow>(
      `WITH sold AS (
         SELECT o.client_id, o.total, o.type
         FROM orders o
         WHERE ${SOLD}
       )
       SELECT c.territory_id, t.name AS territory_name,
              COUNT(DISTINCT c.id)::int AS okb,
              COUNT(DISTINCT sold.client_id) FILTER (WHERE sold.type IN ('sale','exchange'))::int AS akb,
              COALESCE(ROUND(SUM(sold.total)::numeric, 2), 0) AS sales
       FROM clients c
       LEFT JOIN territories t ON t.id = c.territory_id
       LEFT JOIN sold ON sold.client_id = c.id
       GROUP BY c.territory_id, t.name
       ORDER BY sales DESC, t.name`,
      [from, to],
    ),
    pool.query<NamedSalesRow>(
      `SELECT COALESCE(pc.name, NULLIF(trim(p.category), '')) AS name,
              ROUND(SUM(${LINE_SALES})::numeric, 2) AS sales
       FROM orders o
       JOIN order_items i ON i.order_id = o.id
       JOIN products p ON p.id = i.product_id
       LEFT JOIN product_categories pc ON pc.id = p.category_id
       WHERE ${SOLD}
       GROUP BY 1
       HAVING ROUND(SUM(${LINE_SALES})::numeric, 2) <> 0
       ORDER BY sales DESC, name`,
      [from, to],
    ),
    pool.query<NamedSalesRow>(
      `SELECT ch.name AS name, ROUND(SUM(o.total)::numeric, 2) AS sales
       FROM orders o
       JOIN clients c ON c.id = o.client_id
       LEFT JOIN client_channels ch ON ch.id = c.channel_id
       WHERE ${SOLD}
       GROUP BY ch.name
       HAVING ROUND(SUM(o.total)::numeric, 2) <> 0
       ORDER BY sales DESC, ch.name`,
      [from, to],
    ),
  ]);
  return {
    dataset: "sales_breakdown" as const,
    from,
    to,
    territories: territories.rows,
    categories: categories.rows,
    channels: channels.rows,
  };
}

export async function salesCsv(from: string, to: string, part: "territories" | "categories" | "channels", lang: Lang) {
  const report = await sales(from, to);
  if (part === "categories") {
    return toCsv(
      ["Kategoriya", "Sotuv"].map((key) => translate(lang, key)),
      report.categories.map((row) => [row.name ?? translate(lang, "Kategoriyasiz"), money(row.sales)]),
    );
  }
  if (part === "channels") {
    return toCsv(
      ["Kanal", "Sotuv"].map((key) => translate(lang, key)),
      report.channels.map((row) => [row.name ?? translate(lang, "Kanalsiz"), money(row.sales)]),
    );
  }
  return toCsv(
    ["Hudud", "OKB", "AKB", "Sotuv"].map((key) => translate(lang, key)),
    report.territories.map((row) => [row.territory_name ?? translate(lang, "Hududsiz"), row.okb, row.akb, money(row.sales)]),
  );
}
