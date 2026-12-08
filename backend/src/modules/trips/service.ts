import { pool, tx, type Db } from "../../core/db.js";
import { conflict, HttpError, notFound } from "../../core/http.js";
import * as deliveries from "../deliveries/repository.js";
import { applyStatus } from "../orders/service.js";
import { assertAssignee } from "../users/service.js";
import * as warehouses from "../warehouses/repository.js";
import * as repo from "./repository.js";
import { optimizeOrder, pathKm, type Depot, type Point } from "./route.js";

export interface CreateTripInput {
  trip_date: string;
  courier_id: number;
  vehicle?: string | null;
  warehouse_id?: number | null;
  notes?: string | null;
  delivery_ids: number[];
}

async function detail(db: Db, id: number) {
  const { rows } = await db.query(
    `SELECT t.*, u.full_name AS courier_name, w.name AS warehouse_name
     FROM trips t
     JOIN users u ON u.id = t.courier_id
     LEFT JOIN warehouses w ON w.id = t.warehouse_id
     WHERE t.id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  const stops = await repo.listStops(db, id);
  return { ...row, stops };
}

export async function getDetail(id: number) {
  const trip = await detail(pool, id);
  if (!trip) throw notFound("Reys topilmadi");
  return trip;
}

export async function create(input: CreateTripInput) {
  if (!input.delivery_ids.length) throw new HttpError(422, "Kamida bitta yetkazish tanlang");
  const unique = [...new Set(input.delivery_ids)];
  if (unique.length !== input.delivery_ids.length) throw new HttpError(422, "Yetkazish takrorlangan");

  return tx(async (db) => {
    await assertAssignee(input.courier_id, ["courier"], db);
    if (input.warehouse_id != null && !(await warehouses.isActive(db, input.warehouse_id))) {
      throw new HttpError(422, "Ombor topilmadi yoki faol emas");
    }

    for (const deliveryId of unique) {
      const delivery = await repo.getDelivery(db, deliveryId);
      if (!delivery) throw notFound(`Yetkazish #${deliveryId} topilmadi`);
      if (delivery.status !== "pending" && delivery.status !== "on_route") {
        throw conflict(`Yetkazish #${deliveryId} reysga qo'shib bo'lmaydi (${delivery.status})`);
      }
      if (await repo.deliveryBusy(db, deliveryId)) {
        throw conflict(`Yetkazish #${deliveryId} boshqa faol reysda`);
      }
    }

    const trip = await repo.insert(db, input);
    await repo.insertStops(db, trip.id, unique, 1);
    return detail(db, trip.id);
  });
}

export async function addStops(tripId: number, deliveryIds: number[]) {
  if (!deliveryIds.length) throw new HttpError(422, "Kamida bitta yetkazish tanlang");
  const unique = [...new Set(deliveryIds)];

  return tx(async (db) => {
    const trip = await repo.lock(db, tripId);
    if (!trip) throw notFound("Reys topilmadi");
    if (trip.status !== "draft" && trip.status !== "on_route") {
      throw conflict(`"${trip.status}" reysga stop qo'shib bo'lmaydi`);
    }

    for (const deliveryId of unique) {
      const delivery = await repo.getDelivery(db, deliveryId);
      if (!delivery) throw notFound(`Yetkazish #${deliveryId} topilmadi`);
      if (delivery.status !== "pending" && delivery.status !== "on_route") {
        throw conflict(`Yetkazish #${deliveryId} reysga qo'shib bo'lmaydi (${delivery.status})`);
      }
      if (await repo.deliveryBusy(db, deliveryId, tripId)) {
        throw conflict(`Yetkazish #${deliveryId} boshqa faol reysda`);
      }
    }

    const startPos = (await repo.maxPosition(db, tripId)) + 1;
    await repo.insertStops(db, tripId, unique, startPos);
    if (trip.status === "on_route") {
      for (const deliveryId of unique) {
        await deliveries.update(deliveryId, { status: "on_route" }, db);
      }
    }
    return detail(db, tripId);
  });
}

export async function removeStop(tripId: number, stopId: number) {
  return tx(async (db) => {
    const trip = await repo.lock(db, tripId);
    if (!trip) throw notFound("Reys topilmadi");
    if (trip.status !== "draft") throw conflict("Faqat qoralama reysdan stop olib tashlash mumkin");
    const stop = await repo.lockStop(db, tripId, stopId);
    if (!stop) throw notFound("Stop topilmadi");
    await repo.deleteStop(db, tripId, stopId);
    await repo.renumber(db, tripId);
    return detail(db, tripId);
  });
}

export async function reorderStops(tripId: number, stopIds: number[]) {
  return tx(async (db) => {
    const trip = await repo.lock(db, tripId);
    if (!trip) throw notFound("Reys topilmadi");
    if (trip.status !== "draft" && trip.status !== "on_route") {
      throw conflict("Bu reysda tartibni o'zgartirib bo'lmaydi");
    }
    const existing = await repo.listStops(db, tripId);
    if (existing.length !== stopIds.length) throw new HttpError(422, "Stop ro'yxati to'liq emas");
    const set = new Set(existing.map((s: { id: number }) => s.id));
    for (const id of stopIds) {
      if (!set.has(id)) throw new HttpError(422, `Stop #${id} bu reysga tegishli emas`);
    }
    await repo.reorder(db, tripId, stopIds);
    return detail(db, tripId);
  });
}

export async function patchTrip(
  tripId: number,
  input: { vehicle?: string | null; warehouse_id?: number | null; notes?: string | null; status?: "cancelled" },
) {
  return tx(async (db) => {
    const trip = await repo.lock(db, tripId);
    if (!trip) throw notFound("Reys topilmadi");
    if (input.warehouse_id != null && !(await warehouses.isActive(db, input.warehouse_id))) {
      throw new HttpError(422, "Ombor topilmadi yoki faol emas");
    }
    if (input.status === "cancelled") {
      if (trip.status !== "draft" && trip.status !== "on_route") {
        throw conflict(`"${trip.status}" reysni bekor qilib bo'lmaydi`);
      }
      await repo.setStatus(db, tripId, "cancelled");
    } else if (trip.status !== "draft" && trip.status !== "on_route") {
      throw conflict("Yopilgan reysni tahrirlab bo'lmaydi");
    } else {
      await repo.updateMeta(db, tripId, input);
    }
    return detail(db, tripId);
  });
}

export async function start(tripId: number) {
  return tx(async (db) => {
    const trip = await repo.lock(db, tripId);
    if (!trip) throw notFound("Reys topilmadi");
    if (trip.status !== "draft") throw conflict("Faqat qoralama reysni boshlash mumkin");
    const stops = await repo.listStops(db, tripId);
    if (!stops.length) throw conflict("Stopsiz reysni boshlab bo'lmaydi");

    for (const stop of stops) {
      const delivery = await repo.getDelivery(db, stop.delivery_id);
      if (!delivery) throw notFound(`Yetkazish #${stop.delivery_id} topilmadi`);
      if (delivery.status === "delivered" || delivery.status === "failed") {
        throw conflict(`Yetkazish #${stop.delivery_id} allaqachon yopilgan`);
      }
      await deliveries.update(
        delivery.id,
        {
          status: delivery.status === "pending" ? "on_route" : undefined,
          courier_id: trip.courier_id,
          vehicle: trip.vehicle ?? undefined,
        },
        db,
      );
    }

    await repo.setStatus(db, tripId, "on_route");
    return detail(db, tripId);
  });
}

function coord(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function round1(km: number) {
  return Math.round(km * 10) / 10;
}

interface StopView {
  id: number;
  position: number;
  status: string;
  client_name: string;
  order_number: string;
  client_lat: unknown;
  client_lng: unknown;
}

/**
 * Preview only. Positions change when the caller confirms via reorder.
 * Closed stops stay in their slots; only pending stops are permuted.
 */
export async function optimize(tripId: number) {
  const trip = await detail(pool, tripId);
  if (!trip) throw notFound("Reys topilmadi");
  if (trip.status !== "draft" && trip.status !== "on_route") {
    throw conflict("Bu reysda tartibni o'zgartirib bo'lmaydi");
  }

  const stops = trip.stops as StopView[];
  const pending = stops.filter((s) => s.status === "pending");
  const missing = pending.filter((s) => coord(s.client_lat) == null || coord(s.client_lng) == null);
  if (missing.length) {
    const clients = [...new Set(missing.map((s) => s.client_name))].join(", ");
    throw new HttpError(
      422,
      `Koordinatasi yo'q mijozlar: ${clients}. Joylashuvni mijoz kartasida kiriting.`,
    );
  }

  let depot: Depot | null = null;
  if (trip.warehouse_id != null) {
    const wh = await repo.warehousePoint(pool, trip.warehouse_id);
    const lat = coord(wh?.lat);
    const lng = coord(wh?.lng);
    if (lat != null && lng != null) depot = { lat, lng };
  }

  const current: Point[] = pending.map((s) => ({
    id: s.id,
    lat: coord(s.client_lat)!,
    lng: coord(s.client_lng)!,
  }));
  const candidate = optimizeOrder(current, depot, current[0]?.id);
  const currentKm = pathKm(current, depot);
  const candidateKm = pathKm(candidate, depot);
  // Ignore sub-50m noise so a confirm always moves the driver a visible amount.
  const use = candidateKm + 0.05 < currentKm ? candidate : current;

  const queue = use.map((p) => p.id);
  const pendingIds = new Set(queue);
  const afterIds = stops.map((s) => (pendingIds.has(s.id) ? queue.shift()! : s.id));
  const beforeIds = stops.map((s) => s.id);
  const same = afterIds.every((id, i) => id === beforeIds[i]);

  const byId = new Map(stops.map((s) => [s.id, s]));
  const view = (ids: number[]) =>
    ids.map((id, i) => {
      const s = byId.get(id)!;
      return {
        stop_id: s.id,
        position: i + 1,
        client_name: s.client_name,
        order_number: s.order_number,
        status: s.status,
      };
    });

  return {
    method: "nearest_neighbor_2opt" as const,
    origin: depot ? ("warehouse" as const) : ("first_stop" as const),
    reason: (pending.length < 2 ? "too_few" : same ? "already_short" : "improved") as
      | "too_few"
      | "already_short"
      | "improved",
    unchanged: same,
    distance_before_km: round1(currentKm),
    distance_after_km: round1(pathKm(use, depot)),
    saved_km: round1(Math.max(0, currentKm - pathKm(use, depot))),
    before: view(beforeIds),
    after: view(afterIds),
  };
}

export async function completeStop(
  tripId: number,
  stopId: number,
  input: { result: "done" | "failed"; note?: string | null; restock?: boolean; client_request_id?: string | null },
  userId: number,
) {
  const requestId = input.client_request_id?.trim() || null;
  if (requestId) {
    const existing = await repo.findStopByClientRequest(requestId);
    if (existing) {
      const trip = await detail(pool, existing.trip_id);
      if (!trip) throw notFound("Reys topilmadi");
      return trip;
    }
  }

  try {
    return await tx(async (db) => {
      if (requestId) {
        const existing = await repo.findStopByClientRequest(requestId, db);
        if (existing) {
          const trip = await detail(db, existing.trip_id);
          if (!trip) throw notFound("Reys topilmadi");
          return trip;
        }
      }
      const trip = await repo.lock(db, tripId);
      if (!trip) throw notFound("Reys topilmadi");
      if (trip.status !== "on_route") throw conflict("Reys yo'lda emas");
      const stop = await repo.lockStop(db, tripId, stopId);
      if (!stop) throw notFound("Stop topilmadi");
      if (stop.status !== "pending") throw conflict("Stop allaqachon yopilgan");

      const delivery = await repo.getDelivery(db, stop.delivery_id);
      if (!delivery) throw notFound(`Yetkazish #${stop.delivery_id} topilmadi`);

      if (input.result === "done") {
        await applyStatus(db, delivery.order_id, { status: "delivered" }, userId);
        await repo.setStopStatus(db, stopId, "done", input.note, requestId);
      } else {
        if (input.restock) await applyStatus(db, delivery.order_id, { status: "returned" }, userId);
        await deliveries.update(delivery.id, { status: "failed", note: input.note ?? undefined }, db);
        await repo.setStopStatus(db, stopId, "failed", input.note, requestId);
      }

      const pending = await repo.countPendingStops(db, tripId);
      if (pending === 0) await repo.setStatus(db, tripId, "done");
      return detail(db, tripId);
    });
  } catch (err) {
    const pg = err as { code?: string; constraint?: string };
    if (requestId && pg.code === "23505" && pg.constraint?.includes("client_request")) {
      const existing = await repo.findStopByClientRequest(requestId);
      if (existing) {
        const trip = await detail(pool, existing.trip_id);
        if (trip) return trip;
      }
    }
    throw err;
  }
}
