import { tx, type Db } from "../../core/db.js";
import { HttpError, notFound } from "../../core/http.js";
import * as repo from "./repository.js";

export type PayMethod = "cash" | "card" | "transfer";

export interface PayInput {
  supplier_id: number;
  amount: number;
  method: PayMethod;
  note?: string;
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * Posts the frozen payable for a document that is being confirmed in this transaction.
 * Receipt increases what we owe. Supplier return decreases it. No supplier means no posting.
 */
export async function postPayable(db: Db, doc: { id: number; type: string; supplier_id: number | null }) {
  if (!doc.supplier_id || (doc.type !== "receipt" && doc.type !== "supplier_return")) return 0;
  const locked = await db.query(`SELECT 1 FROM suppliers WHERE id=$1 FOR UPDATE`, [doc.supplier_id]);
  if (!locked.rowCount) throw notFound("Yetkazuvchi topilmadi");
  const { rows } = await db.query<{ amount: number }>(
    `SELECT COALESCE(ROUND(SUM(l.qty * p.cost)::numeric, 2), 0) AS amount
     FROM warehouse_doc_lines l JOIN products p ON p.id = l.product_id
     WHERE l.doc_id = $1`,
    [doc.id],
  );
  const signed = doc.type === "supplier_return" ? -Number(rows[0]?.amount ?? 0) : Number(rows[0]?.amount ?? 0);
  await db.query(`UPDATE warehouse_docs SET ap_amount = $2 WHERE id = $1`, [doc.id, signed]);
  await repo.changeBalance(db, doc.supplier_id, signed);
  return signed;
}

/** Payment lowers what we owe the supplier. An inactive supplier can still be paid. */
export function pay(input: PayInput, userId: number) {
  const amount = round(input.amount);
  if (!(amount > 0)) throw new HttpError(422, "Summa musbat bo'lishi kerak");
  return tx(async (db) => {
    const locked = await db.query(`SELECT 1 FROM suppliers WHERE id=$1 FOR UPDATE`, [input.supplier_id]);
    if (!locked.rowCount) throw notFound("Yetkazuvchi topilmadi");
    const { rows } = await db.query(
      `INSERT INTO supplier_payments (supplier_id, amount, method, note, user_id)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [input.supplier_id, amount, input.method, input.note ?? null, userId],
    );
    await repo.changeBalance(db, input.supplier_id, -amount);
    return rows[0];
  });
}
