import { tx } from "../../core/db.js";
import { HttpError, notFound } from "../../core/http.js";
import { applyStatus } from "../orders/service.js";
import { assertAssignee } from "../users/service.js";
import * as repo from "./repository.js";

export type PatchInput = {
  courier_id?: number | null;
  vehicle?: string;
  status?: "pending" | "on_route" | "delivered" | "failed";
  note?: string;
  scheduled_at?: string;
  restock?: boolean;
  client_request_id?: string | null;
};

/** Idempotent delivery patch: same `client_request_id` returns the stored row without a second status write. */
export async function patch(id: number, input: PatchInput, userId: number) {
  const requestId = input.client_request_id?.trim() || null;
  if (requestId) {
    const existing = await repo.findByClientRequest(requestId);
    if (existing) return { delivery: existing, replay: true };
  }

  try {
    return await tx(async (db) => {
      if (requestId) {
        const existing = await repo.findByClientRequest(requestId, db);
        if (existing) return { delivery: existing, replay: true };
      }
      const locked = await repo.lock(db, id);
      if (!locked) throw notFound("Yetkazish topilmadi");
      if (input.courier_id && input.courier_id !== locked.courier_id) {
        await assertAssignee(input.courier_id, ["courier"], db);
      }
      if (input.restock && input.status !== "failed") {
        throw new HttpError(422, "Omborga qaytarish faqat muvaffaqiyatsiz yetkazishda");
      }
      if (input.status === "delivered") {
        await applyStatus(db, locked.order_id, { status: "delivered" }, userId);
      }
      if (input.status === "failed" && input.restock) {
        await applyStatus(db, locked.order_id, { status: "returned" }, userId);
      }
      const delivery = await repo.update(
        id,
        {
          courier_id: input.courier_id,
          vehicle: input.vehicle,
          status: input.status,
          note: input.note,
          scheduled_at: input.scheduled_at,
          client_request_id: requestId,
        },
        db,
      );
      return { delivery, replay: false };
    });
  } catch (err) {
    const pg = err as { code?: string; constraint?: string };
    if (requestId && pg.code === "23505" && pg.constraint?.includes("client_request")) {
      const existing = await repo.findByClientRequest(requestId);
      if (existing) return { delivery: existing, replay: true };
    }
    throw err;
  }
}
