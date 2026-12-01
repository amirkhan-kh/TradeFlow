import { tx, type Db } from "../../core/db.js";
import { HttpError } from "../../core/http.js";
import { emit, stockPayload } from "../integrations/events.js";
import * as warehouses from "../warehouses/repository.js";
import { lotIdFor, receive } from "./lots.js";
import * as repo from "./repository.js";

export interface MoveInput {
  type: "in" | "out" | "transfer";
  warehouse_id: number;
  to_warehouse_id?: number;
  product_id: number;
  quantity: number;
  note?: string;
  idempotency_key?: string;
  lot_code?: string;
  expires_at?: string;
}

export async function move(input: MoveInput, userId: number) {
  if (input.idempotency_key) {
    const existing = await repo.findByKey(input.idempotency_key);
    if (existing) return existing;
  }
  if (input.type === "transfer" && (!input.to_warehouse_id || input.to_warehouse_id === input.warehouse_id)) {
    throw new HttpError(422, "Ko'chirish uchun boshqa omborni tanlang");
  }
  if ((input.lot_code || input.expires_at) && input.type !== "in") throw new HttpError(422, "Partiya faqat kirimda");
  if (!input.lot_code && input.expires_at) throw new HttpError(422, "Partiya kodi kerak");

  return tx(async (db) => {
    const target = input.type === "in" ? input.warehouse_id : input.type === "transfer" ? input.to_warehouse_id! : null;
    if (target && !(await warehouses.isActive(db, target))) throw new HttpError(422, "Ombor topilmadi yoki faol emas");
    let lot_id: number | null = null;
    if (input.type === "in") {
      await repo.add(db, input.warehouse_id, input.product_id, input.quantity);
      if (input.lot_code) {
        lot_id = await receive(db, {
          warehouseId: input.warehouse_id,
          productId: input.product_id,
          lotCode: input.lot_code,
          expiresAt: input.expires_at,
          qty: input.quantity,
        });
      }
    }
    if (input.type === "out") {
      lot_id = lotIdFor(await repo.remove(db, input.warehouse_id, input.product_id, input.quantity), input.quantity);
    }
    if (input.type === "transfer") {
      const slices = await repo.remove(db, input.warehouse_id, input.product_id, input.quantity);
      await repo.add(db, input.to_warehouse_id!, input.product_id, input.quantity);
      for (const slice of slices) {
        await receive(db, {
          warehouseId: input.to_warehouse_id!,
          productId: input.product_id,
          lotCode: slice.lot_code,
          expiresAt: slice.expires_at,
          qty: slice.qty,
        });
      }
      lot_id = lotIdFor(slices, input.quantity);
    }
    const movement = await repo.recordMovement(db, {
      type: input.type,
      warehouse_id: input.warehouse_id,
      to_warehouse_id: input.to_warehouse_id,
      product_id: input.product_id,
      quantity: input.quantity,
      note: input.note,
      user_id: userId,
      idempotency_key: input.idempotency_key,
      lot_id,
    });
    await emit(db, "stock.moved", () => stockPayload(db, movement.id));
    return movement;
  });
}

/**
 * One document line, inside the caller's transaction.
 * `adjust` quantity is signed. The idempotency key is unique per line (`whdoc:{docId}:{productId}`).
 */
export async function applyDocLine(
  db: Db,
  input: {
    type: "in" | "out" | "adjust";
    warehouse_id: number;
    product_id: number;
    quantity: number;
    reference: string;
    note?: string | null;
    user_id: number;
    idempotency_key: string;
    lot_code?: string | null;
    expires_at?: string | null;
  },
) {
  const { rows } = await db.query(`SELECT * FROM stock_movements WHERE idempotency_key=$1`, [input.idempotency_key]);
  if (rows[0]) return rows[0];

  let lot_id: number | null = null;
  if ((input.lot_code || input.expires_at) && input.type !== "in") throw new HttpError(422, "Partiya faqat kirimda");
  if (!input.lot_code && input.expires_at) throw new HttpError(422, "Partiya kodi kerak");

  if (input.type === "in") {
    if (input.quantity <= 0) throw new HttpError(422, "Kirim va chiqim miqdori musbat bo'lishi kerak");
    await repo.add(db, input.warehouse_id, input.product_id, input.quantity);
    if (input.lot_code) {
      lot_id = await receive(db, {
        warehouseId: input.warehouse_id,
        productId: input.product_id,
        lotCode: input.lot_code,
        expiresAt: input.expires_at,
        qty: input.quantity,
      });
    }
  } else if (input.type === "out") {
    if (input.quantity <= 0) throw new HttpError(422, "Kirim va chiqim miqdori musbat bo'lishi kerak");
    lot_id = lotIdFor(await repo.remove(db, input.warehouse_id, input.product_id, input.quantity), input.quantity);
  } else if (input.quantity > 0) {
    await repo.add(db, input.warehouse_id, input.product_id, input.quantity);
  } else if (input.quantity < 0) {
    lot_id = lotIdFor(await repo.remove(db, input.warehouse_id, input.product_id, -input.quantity), -input.quantity);
  } else {
    throw new HttpError(422, "Tuzatish miqdori 0 bo'lmasligi kerak");
  }

  const movement = await repo.recordMovement(db, {
    type: input.type,
    warehouse_id: input.warehouse_id,
    product_id: input.product_id,
    quantity: input.quantity,
    reference: input.reference,
    note: input.note,
    user_id: input.user_id,
    idempotency_key: input.idempotency_key,
    lot_id,
  });
  await emit(db, "stock.moved", () => stockPayload(db, movement.id));
  return movement;
}
