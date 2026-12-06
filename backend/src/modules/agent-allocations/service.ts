import { tx } from "../../core/db.js";
import { HttpError, notFound, type PageQuery } from "../../core/http.js";
import { emit, stockPayload } from "../integrations/events.js";
import { lotIdFor } from "../stock/lots.js";
import * as stock from "../stock/repository.js";
import { findById } from "../users/repository.js";
import { assertAssignee } from "../users/service.js";
import * as warehouses from "../warehouses/repository.js";
import * as repo from "./repository.js";
import type { AllocationInput } from "./repository.js";

export function record(input: AllocationInput, actorId: number) {
  return tx(async (db) => {
    await db.query(`SELECT id FROM users WHERE id=$1 FOR UPDATE`, [input.user_id]);
    await assertAssignee(input.user_id, ["agent"], db);
    const product = await db.query<{ active: boolean }>(`SELECT active FROM products WHERE id=$1`, [input.product_id]);
    if (!product.rows[0]?.active) throw new HttpError(422, `Tovar #${input.product_id} topilmadi yoki faol emas`);
    if (!(await warehouses.isActive(db, input.warehouse_id))) throw new HttpError(422, "Ombor topilmadi yoki faol emas");

    let lot_id: number | null = null;
    if (input.kind === "give") {
      lot_id = lotIdFor(await stock.remove(db, input.warehouse_id, input.product_id, input.quantity), input.quantity);
      await repo.addHolding(db, input.user_id, input.product_id, input.quantity);
    } else {
      const left = await repo.takeHolding(db, input.user_id, input.product_id, input.quantity);
      if (left == null) throw new HttpError(422, "Agentda yetarli tovar yo'q");
      await stock.add(db, input.warehouse_id, input.product_id, input.quantity);
    }

    const movement = await stock.recordMovement(db, {
      type: input.kind === "give" ? "out" : "in",
      warehouse_id: input.warehouse_id,
      product_id: input.product_id,
      quantity: input.quantity,
      reference: `agent:${input.user_id}`,
      note: input.note,
      user_id: actorId,
      lot_id,
    });
    await emit(db, "stock.moved", () => stockPayload(db, movement.id));
    const row = await repo.insert(db, { ...input, movement_id: movement.id, created_by: actorId });
    return { ...row, holding: await repo.holding(db, input.user_id, input.product_id) };
  });
}

export async function ledger(userId: number, page: PageQuery) {
  if (!(await findById(userId))) throw notFound("Xodim topilmadi");
  return repo.list(userId, page);
}
