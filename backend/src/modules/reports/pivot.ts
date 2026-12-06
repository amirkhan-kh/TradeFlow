import { pool } from "../../core/db.js";
import { toXlsx } from "./xlsx.js";
import { HttpError } from "../../core/http.js";

const MAX_COLS = 24;
const MAX_ROWS = 200;

interface Dimension {
  label: string;
  sql: string;
}

interface Measure {
  label: string;
  sql: string;
  money: boolean;
}

interface Dataset {
  label: string;
  from: string;
  date: string;
  dimensions: Record<string, Dimension>;
  measures: Record<string, Measure>;
}

/** Field SQL is fixed here. Request text never becomes SQL. */
const DATASETS: Record<string, Dataset> = {
  orders: {
    label: "Buyurtmalar",
    from: `orders o
      JOIN clients c ON c.id = o.client_id
      LEFT JOIN territories t ON t.id = c.territory_id
      JOIN warehouses w ON w.id = o.warehouse_id
      LEFT JOIN users u ON u.id = o.agent_id`,
    date: `(o.created_at AT TIME ZONE 'UTC')::date`,
    dimensions: {
      status: { label: "Holat", sql: "o.status" },
      type: { label: "Tur", sql: "o.type" },
      territory: { label: "Hudud", sql: "COALESCE(t.name, '')" },
      warehouse: { label: "Ombor", sql: "w.name" },
      agent: { label: "Agent", sql: "COALESCE(u.full_name, '')" },
    },
    measures: {
      total: { label: "Summa", sql: "SUM(o.total)", money: true },
      count: { label: "Soni", sql: "COUNT(*)", money: false },
    },
  },
  stock_movements: {
    label: "Tovar harakati",
    from: `stock_movements m
      JOIN warehouses w ON w.id = m.warehouse_id
      JOIN products p ON p.id = m.product_id`,
    date: `(m.created_at AT TIME ZONE 'UTC')::date`,
    dimensions: {
      type: { label: "Turi", sql: "m.type" },
      warehouse: { label: "Ombor", sql: "w.name" },
      category: { label: "Kategoriya", sql: "COALESCE(NULLIF(trim(p.category), ''), '')" },
    },
    measures: {
      quantity: { label: "Miqdor", sql: "SUM(m.quantity)", money: false },
      count: { label: "Soni", sql: "COUNT(*)", money: false },
    },
  },
  payments: {
    label: "To'lovlar",
    from: `payments p
      JOIN clients c ON c.id = p.client_id
      LEFT JOIN territories t ON t.id = c.territory_id`,
    date: `(p.created_at AT TIME ZONE 'UTC')::date`,
    dimensions: {
      method: { label: "To'lov turi", sql: "p.method" },
      territory: { label: "Hudud", sql: "COALESCE(t.name, '')" },
    },
    measures: {
      amount: { label: "Summa", sql: "SUM(p.amount)", money: true },
      count: { label: "Soni", sql: "COUNT(*)", money: false },
    },
  },
  visits: {
    label: "Tashriflar",
    from: `visits v
      JOIN users u ON u.id = v.agent_id
      JOIN clients c ON c.id = v.client_id
      LEFT JOIN territories t ON t.id = c.territory_id`,
    date: `v.planned_at`,
    dimensions: {
      status: { label: "Holat", sql: "v.status" },
      agent: { label: "Agent", sql: "u.full_name" },
      territory: { label: "Hudud", sql: "COALESCE(t.name, '')" },
    },
    measures: {
      count: { label: "Soni", sql: "COUNT(*)", money: false },
    },
  },
};

export interface PivotQuery {
  dataset: string;
  row: string;
  col?: string;
  value: string;
  from: string;
  to: string;
}

interface Group {
  row_key: string;
  col_key: string;
  amount: number;
}

export function catalog() {
  return {
    items: Object.entries(DATASETS).map(([id, ds]) => ({
      id,
      label: ds.label,
      dimensions: Object.entries(ds.dimensions).map(([field, dim]) => ({ id: field, label: dim.label })),
      measures: Object.entries(ds.measures).map(([field, measure]) => ({ id: field, label: measure.label, money: measure.money })),
    })),
  };
}

function pick(query: PivotQuery) {
  const ds = DATASETS[query.dataset];
  if (!ds) throw new HttpError(422, "Ma'lumot to'plami noto'g'ri");
  const row = ds.dimensions[query.row];
  if (!row) throw new HttpError(422, "Qator maydoni noto'g'ri");
  const colId = query.col?.trim() || "";
  const col = colId ? ds.dimensions[colId] : undefined;
  if (colId && !col) throw new HttpError(422, "Ustun maydoni noto'g'ri");
  if (col && colId === query.row) throw new HttpError(422, "Qator va ustun bir xil bo'lmasin");
  const measure = ds.measures[query.value];
  if (!measure) throw new HttpError(422, "Qiymat maydoni noto'g'ri");
  return { ds, row, col, measure };
}

export async function pivot(query: PivotQuery) {
  const { ds, row, col, measure } = pick(query);
  const colSql = col ? col.sql : "''";
  const { rows } = await pool.query<Group>(
    `SELECT ${row.sql} AS row_key, ${colSql} AS col_key, ${measure.sql} AS amount
     FROM ${ds.from}
     WHERE ${ds.date} BETWEEN $1::date AND $2::date
     GROUP BY 1, 2
     LIMIT 5000`,
    [query.from, query.to],
  );
  const columns = [...new Set(rows.map((group) => group.col_key ?? ""))].sort((a, b) => a.localeCompare(b));
  if (col && columns.length > MAX_COLS) throw new HttpError(422, "Ustunlar juda ko'p. Boshqa kesim tanlang.");

  const grouped = new Map<string, { key: string; cells: Record<string, number>; total: number }>();
  for (const group of rows) {
    const key = group.row_key ?? "";
    const column = group.col_key ?? "";
    const amount = Number(group.amount ?? 0);
    let line = grouped.get(key);
    if (!line) {
      line = { key, cells: {}, total: 0 };
      grouped.set(key, line);
    }
    line.cells[column] = amount;
    line.total = Math.round((line.total + amount) * 100) / 100;
  }
  const all = [...grouped.values()].sort((a, b) => Math.abs(b.total) - Math.abs(a.total) || a.key.localeCompare(b.key));
  const truncated = all.length > MAX_ROWS;
  const table = truncated ? all.slice(0, MAX_ROWS) : all;
  const columnTotals: Record<string, number> = {};
  for (const column of columns) {
    columnTotals[column] = Math.round(table.reduce((sum, line) => sum + (line.cells[column] ?? 0), 0) * 100) / 100;
  }
  return {
    dataset: query.dataset,
    row: query.row,
    col: col ? query.col : null,
    value: query.value,
    money: measure.money,
    from: query.from,
    to: query.to,
    columns,
    rows: table,
    columnTotals,
    truncated,
  };
}

export async function pivotXlsx(query: PivotQuery) {
  const table = await pivot(query);
  const head = ["Qator", ...table.columns.map((column) => column || "—"), "Jami"];
  const lines: (string | number | null)[][] = [
    head,
    ...table.rows.map((line) => [line.key || "—", ...table.columns.map((column) => line.cells[column] ?? 0), line.total]),
  ];
  return toXlsx(lines);
}

function csvCell(value: string | number | null | undefined) {
  const text = value == null || value === "" ? "—" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export async function pivotCsv(query: PivotQuery) {
  const table = await pivot(query);
  const head = ["Qator", ...table.columns.map((column) => column || "—"), "Jami"];
  const lines = [
    head,
    ...table.rows.map((line) => [line.key || "—", ...table.columns.map((column) => line.cells[column] ?? 0), line.total]),
  ];
  return `\uFEFF${lines.map((line) => line.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
