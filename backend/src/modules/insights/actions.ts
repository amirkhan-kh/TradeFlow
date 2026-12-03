import { pool, tx } from "../../core/db.js";
import { conflict, HttpError, notFound } from "../../core/http.js";
import * as audits from "../audits/service.js";
import * as deliveries from "../deliveries/repository.js";
import * as tripsRepo from "../trips/repository.js";
import * as trips from "../trips/service.js";
import { assertAssignee } from "../users/service.js";
import * as repo from "./repository.js";

export type InsightWrite =
  | { agent: "audit"; type: "create_audit"; warehouse_id: number; auditor_id?: number | null }
  | { agent: "logistics"; type: "assign_courier"; delivery_id: number; courier_id?: number | null }
  | {
      agent: "logistics";
      type: "draft_trip";
      delivery_ids: number[];
      courier_id?: number | null;
      warehouse_id?: number | null;
    };

/** One write-path from an insight finding. Chat never calls this. */
export async function applyAction(input: InsightWrite, userId: number) {
  if (input.type === "create_audit") return createAudit(input, userId);
  if (input.type === "assign_courier") return assignCourier(input);
  return draftTrip(input);
}

async function createAudit(
  input: { warehouse_id: number; auditor_id?: number | null },
  userId: number,
) {
  let auditorId = input.auditor_id ?? null;
  if (auditorId == null) auditorId = await repo.leastBusyAuditor();
  const audit = await audits.create(
    { warehouse_id: input.warehouse_id, auditor_id: auditorId, note: "Aqlli agent: inventarizatsiya" },
    userId,
  );
  return { audit, href: `/dashboard/audits/${audit.id}` };
}

async function assignCourier(input: { delivery_id: number; courier_id?: number | null }) {
  return tx(async (db) => {
    const delivery = await deliveries.lock(db, input.delivery_id);
    if (!delivery) throw notFound("Yetkazish topilmadi");
    if (delivery.status !== "pending" && delivery.status !== "on_route") {
      throw conflict("Faqat ochiq yetkazishga kuryer biriktirish mumkin");
    }
    if (await tripsRepo.deliveryBusy(db, input.delivery_id)) {
      throw conflict("Yetkazish faol reysda — avval reysdan chiqaring");
    }
    const courierId = input.courier_id ?? (await repo.leastBusyCourier(delivery.courier_id));
    if (courierId == null) throw new HttpError(422, "Boshqa faol kuryer yo'q");
    await assertAssignee(courierId, ["courier"], db);
    if (Number(delivery.courier_id) === courierId) throw conflict("Bu kuryer allaqachon biriktirilgan");
    const row = await deliveries.update(input.delivery_id, { courier_id: courierId }, db);
    return { delivery: row, href: `/dashboard/deliveries?status=${row.status}` };
  });
}

async function draftTrip(input: { delivery_ids: number[]; courier_id?: number | null; warehouse_id?: number | null }) {
  const courierId = input.courier_id ?? (await repo.leastBusyCourier());
  if (courierId == null) throw new HttpError(422, "Faol kuryer yo'q");
  const { rows } = await pool.query<{ d: string }>(`SELECT current_date::text AS d`);
  const trip = await trips.create({
    trip_date: rows[0].d,
    courier_id: courierId,
    warehouse_id: input.warehouse_id ?? null,
    notes: "Aqlli agent: qoralama reys",
    delivery_ids: input.delivery_ids,
  });
  return { trip, href: `/dashboard/trips/${trip.id}` };
}
