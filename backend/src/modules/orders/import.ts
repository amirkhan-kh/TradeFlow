import { tx } from "../../core/db.js";
import { HttpError } from "../../core/http.js";
import { translate, type Lang } from "../../core/i18n.js";
import * as repo from "./repository.js";
import type { OrderStatus, OrderType } from "./repository.js";
import { applyStatus, transitionError } from "./service.js";

const MAX_ROWS = 200;
const STATUSES = new Set<OrderStatus>(["confirmed", "shipped", "delivered", "cancelled", "returned"]);
const NUMBER_HEADER = new Set(["number", "raqam", "buyurtma", "order", "№"]);

export interface ImportRow {
  line: number;
  number: string;
  status: string;
  current: string | null;
  ok: boolean;
  error: string | null;
}

export interface ImportStep {
  id: number;
  status: OrderStatus;
}

export interface ImportPreview {
  rows: ImportRow[];
  ready: number;
  failed: number;
  steps: ImportStep[];
}

function splitLine(line: string, sep: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else quoted = false;
      } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      cells.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

/** Two columns, comma or semicolon. A header row is skipped. Blank lines are ignored. */
export function parseCsv(text: string): { line: number; cells: string[] }[] {
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = src.split("\n");
  const first = lines.find((line) => line.trim());
  if (!first) throw new HttpError(422, "CSV bo'sh");
  const sep = first.includes(";") && !first.includes(",") ? ";" : ",";
  const rows: { line: number; cells: string[] }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    rows.push({ line: i + 1, cells: splitLine(trimmed, sep) });
  }
  if (NUMBER_HEADER.has(rows[0].cells[0]?.toLowerCase())) rows.shift();
  if (rows.length === 0) throw new HttpError(422, "CSV bo'sh");
  if (rows.length > MAX_ROWS) throw new HttpError(422, "Importda ko'pi bilan 200 qator");
  return rows;
}

/**
 * Dry run. Walks the file in order and remembers a row's new status, so two legal
 * steps for one order (confirmed, then shipped) both preview as ok. Nothing is written.
 */
export async function previewImport(csv: string, lang: Lang): Promise<ImportPreview> {
  const parsed = parseCsv(csv);
  const virtual = new Map<string, { id: number; status: OrderStatus; type: OrderType }>();
  const rows: ImportRow[] = [];
  const steps: ImportStep[] = [];

  for (const row of parsed) {
    const number = row.cells[0] ?? "";
    const status = (row.cells[1] ?? "").toLowerCase();
    let current: string | null = null;
    let error: string | null = null;

    if (row.cells.length !== 2 || !number) error = "Ustunlar: raqam, holat";
    else {
      let known = virtual.get(number);
      if (!known) {
        const found = await repo.findByNumber(number);
        if (found) known = found;
      }
      if (!known) error = "Buyurtma topilmadi";
      else {
        current = known.status;
        if (!STATUSES.has(status as OrderStatus)) error = "status noto'g'ri";
        else {
          error = transitionError(known.type, known.status, status as OrderStatus);
          if (!error) {
            virtual.set(number, { ...known, status: status as OrderStatus });
            steps.push({ id: known.id, status: status as OrderStatus });
          }
        }
      }
    }

    rows.push({
      line: row.line,
      number,
      status,
      current,
      ok: error === null,
      error: error ? translate(lang, error) : null,
    });
  }

  const failed = rows.filter((row) => !row.ok).length;
  return { rows, ready: rows.length - failed, failed, steps };
}

/** Applies a preview that had zero failures. One transaction: any stock error rolls the whole file back. */
export function commitImport(steps: ImportStep[], userId: number) {
  return tx(async (db) => {
    for (const step of steps) await applyStatus(db, step.id, { status: step.status }, userId);
  });
}
