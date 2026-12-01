import { pool, tx, type Db } from "../../core/db.js";
import { conflict, HttpError, notFound } from "../../core/http.js";
import { applyDocLine } from "../stock/service.js";
import { postPayable } from "../suppliers/service.js";
import * as suppliers from "../suppliers/repository.js";
import * as warehouses from "../warehouses/repository.js";
import * as repo from "./repository.js";
import type { DocType } from "./repository.js";

async function detail(db: Db, id: number) {
  const { rows } = await db.query(
    `SELECT d.*, w.name AS warehouse_name, u.full_name AS created_by_name, s.name AS supplier_name
     FROM warehouse_docs d
     JOIN warehouses w ON w.id = d.warehouse_id
     LEFT JOIN users u ON u.id = d.created_by
     LEFT JOIN suppliers s ON s.id = d.supplier_id
     WHERE d.id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return { ...row, lines: await repo.lines(db, id) };
}

export async function getDetail(id: number) {
  const doc = await detail(pool, id);
  if (!doc) throw notFound("Hujjat topilmadi");
  return doc;
}

function movementType(type: DocType): "in" | "out" | "adjust" {
  if (type === "receipt") return "in";
  if (type === "adjustment") return "adjust";
  return "out";
}

function supplierAllowed(type: DocType) {
  return type === "receipt" || type === "supplier_return";
}

async function assertSupplier(db: Db, type: DocType, supplierId: number | null | undefined, required: boolean) {
  if (!supplierAllowed(type)) {
    if (supplierId != null) throw new HttpError(422, "Yetkazuvchi faqat kirim va qaytarish hujjatida");
    return;
  }
  if (supplierId == null) {
    if (required) throw new HttpError(422, "Yetkazuvchi tanlang");
    return;
  }
  if (!(await suppliers.isActive(db, supplierId))) throw new HttpError(422, "Yetkazuvchi topilmadi yoki faol emas");
}

function assertLot(type: DocType, lotCode?: string | null, expiresAt?: string | null) {
  if ((lotCode || expiresAt) && type !== "receipt") throw new HttpError(422, "Partiya faqat kirimda");
  if (!lotCode && expiresAt) throw new HttpError(422, "Partiya kodi kerak");
}

function assertQty(type: DocType, qty: number) {
  if (type === "adjustment") {
    if (qty === 0) throw new HttpError(422, "Tuzatish miqdori 0 bo'lmasligi kerak");
    return;
  }
  if (qty <= 0) throw new HttpError(422, "Kirim va chiqim miqdori musbat bo'lishi kerak");
}

async function requireDraft(db: Db, id: number) {
  const doc = await repo.lock(db, id);
  if (!doc) throw notFound("Hujjat topilmadi");
  if (doc.status !== "draft") throw conflict("Faqat qoralama hujjatni o'zgartirish mumkin");
  return doc;
}

export async function create(
  input: {
    type: DocType;
    warehouse_id: number;
    note?: string | null;
    supplier_id?: number | null;
    lines?: { product_id: number; qty: number; lot_code?: string | null; expires_at?: string | null }[];
  },
  userId: number,
) {
  return tx(async (db) => {
    if (!(await warehouses.isActive(db, input.warehouse_id))) throw new HttpError(422, "Ombor topilmadi yoki faol emas");
    await assertSupplier(db, input.type, input.supplier_id, input.type === "supplier_return");
    const seen = new Set<number>();
    for (const line of input.lines ?? []) {
      if (seen.has(line.product_id)) throw new HttpError(422, "Tovar qatorda takrorlangan");
      seen.add(line.product_id);
      assertLot(input.type, line.lot_code, line.expires_at);
      assertQty(input.type, line.qty);
      if (!(await repo.activeProduct(db, line.product_id))) {
        throw new HttpError(422, `Tovar #${line.product_id} topilmadi yoki faol emas`);
      }
    }
    const doc = await repo.insert(db, { ...input, created_by: userId });
    for (const line of input.lines ?? []) await repo.upsertLine(db, doc.id, line);
    return detail(db, doc.id);
  });
}

export async function addLine(id: number, line: { product_id: number; qty: number; lot_code?: string | null; expires_at?: string | null }) {
  return tx(async (db) => {
    const doc = await requireDraft(db, id);
    assertLot(doc.type, line.lot_code, line.expires_at);
    assertQty(doc.type, line.qty);
    if (!(await repo.activeProduct(db, line.product_id))) {
      throw new HttpError(422, `Tovar #${line.product_id} topilmadi yoki faol emas`);
    }
    await repo.upsertLine(db, id, line);
    return detail(db, id);
  });
}

export async function removeLine(id: number, lineId: number) {
  return tx(async (db) => {
    await requireDraft(db, id);
    if (!(await repo.deleteLine(db, id, lineId))) throw notFound("Qator topilmadi");
    return detail(db, id);
  });
}

export async function patchNote(id: number, note: string | null) {
  return tx(async (db) => {
    await requireDraft(db, id);
    await repo.setNote(db, id, note);
    return detail(db, id);
  });
}

export async function cancel(id: number) {
  return tx(async (db) => {
    await requireDraft(db, id);
    await repo.setStatus(db, id, "cancelled", false);
    return detail(db, id);
  });
}

/** Writes one stock movement per line. A second call finds status confirmed and does nothing to stock. */
export async function confirm(id: number, userId: number) {
  return tx(async (db) => {
    const doc = await repo.lock(db, id);
    if (!doc) throw notFound("Hujjat topilmadi");
    if (doc.status !== "draft") throw conflict("Faqat qoralama hujjatni tasdiqlash mumkin");
    if (!(await warehouses.isActive(db, doc.warehouse_id))) throw new HttpError(422, "Ombor topilmadi yoki faol emas");
    await assertSupplier(db, doc.type, doc.supplier_id, doc.type === "supplier_return");

    const docLines = await repo.lines(db, id);
    if (!docLines.length) throw new HttpError(422, "Kamida bitta qator kiriting");

    const type = movementType(doc.type);
    for (const line of docLines) {
      if (!(await repo.activeProduct(db, line.product_id))) {
        throw new HttpError(422, `Tovar #${line.product_id} topilmadi yoki faol emas`);
      }
      await applyDocLine(db, {
        type,
        warehouse_id: doc.warehouse_id,
        product_id: line.product_id,
        quantity: line.qty,
        lot_code: doc.type === "receipt" ? line.lot_code : null,
        expires_at: doc.type === "receipt" ? line.expires_at : null,
        reference: doc.number,
        note: doc.note,
        user_id: userId,
        idempotency_key: `whdoc:${doc.id}:${line.product_id}`,
      });
    }
    await postPayable(db, doc);
    await repo.setStatus(db, id, "confirmed", true);
    return detail(db, id);
  });
}
