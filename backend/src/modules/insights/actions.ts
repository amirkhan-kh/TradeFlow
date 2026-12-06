import { pool, tx } from "../../core/db.js";
import { conflict, HttpError, notFound } from "../../core/http.js";
import * as audits from "../audits/service.js";
import * as payments from "../payments/service.js";
import * as stock from "../stock/service.js";
import * as warehouses from "../warehouses/repository.js";
import * as deliveries from "../deliveries/repository.js";
import * as tripsRepo from "../trips/repository.js";
import * as trips from "../trips/service.js";
import { applyStatus } from "../orders/service.js";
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
    }
  | { agent: "sales"; type: "plan_visit"; client_id: number; agent_id: number }
  | { agent: "finance"; type: "record_payment"; client_id: number; amount: number; method: "cash" | "card" | "transfer" }
  | { agent: "stock"; type: "transfer_stock"; product_id: number; from_warehouse_id: number; to_warehouse_id: number; quantity: number }
  | { agent: "logistics"; type: "restock_failed"; delivery_id: number };

/** One write-path from an insight finding. Chat never calls this. */
export async function applyAction(input: InsightWrite, userId: number) {
  if (input.type === "create_audit") return createAudit(input, userId);
  if (input.type === "assign_courier") return assignCourier(input);
  if (input.type === "plan_visit") return planVisit(input);
  if (input.type === "record_payment") return recordPayment(input, userId);
  if (input.type === "transfer_stock") return transferStock(input, userId);
  if (input.type === "restock_failed") return restockFailed(input, userId);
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

async function restockFailed(input: { delivery_id: number }, userId: number) {
  return tx(async (db) => {
    const locked = await deliveries.lock(db, input.delivery_id);
    if (!locked) throw notFound("Yetkazish topilmadi");
    if (locked.status !== "failed") throw new HttpError(422, "Omborga qaytarish faqat muvaffaqiyatsiz yetkazishda");
    const order = await applyStatus(db, Number(locked.order_id), { status: "returned" }, userId);
    return { order: { id: order.id, status: order.status }, href: "/dashboard/deliveries?status=failed" };
  });
}

async function transferStock(
  input: { product_id: number; from_warehouse_id: number; to_warehouse_id: number; quantity: number },
  userId: number,
) {
  if (input.from_warehouse_id === input.to_warehouse_id) throw new HttpError(422, "Ko'chirish uchun boshqa omborni tanlang");
  const { rows: products } = await pool.query(`SELECT id FROM products WHERE id=$1 AND active`, [input.product_id]);
  if (!products[0]) throw notFound("Tovar topilmadi");
  if (!(await warehouses.isActive(pool, input.from_warehouse_id)) || !(await warehouses.isActive(pool, input.to_warehouse_id))) {
    throw new HttpError(422, "Ombor topilmadi yoki faol emas");
  }
  const { rows: today } = await pool.query<{ d: string }>(`SELECT current_date::text AS d`);
  const key = `insight-transfer:${input.product_id}:${input.to_warehouse_id}:${today[0].d}`;
  const movement = await stock.move(
    {
      type: "transfer",
      warehouse_id: input.from_warehouse_id,
      to_warehouse_id: input.to_warehouse_id,
      product_id: input.product_id,
      quantity: input.quantity,
      note: "Aqlli agent: ko'chirish",
      idempotency_key: key,
    },
    userId,
  );
  return { movement: { id: movement.id as number, quantity: Number(movement.quantity) }, href: "/dashboard/stock" };
}

async function recordPayment(
  input: { client_id: number; amount: number; method: "cash" | "card" | "transfer" },
  userId: number,
) {
  return tx(async (db) => {
    const { rows: clients } = await db.query<{ id: number; balance: string }>(
      `SELECT id, balance FROM clients WHERE id=$1 FOR UPDATE`,
      [input.client_id],
    );
    if (!clients[0]) throw notFound("Mijoz topilmadi");
    const { rows: today } = await db.query<{ d: string }>(`SELECT current_date::text AS d`);
    const note = `insight-collect:${input.client_id}:${today[0].d}`;
    const { rows: existing } = await db.query<{ id: number; amount: string }>(
      `SELECT id, amount FROM payments WHERE client_id=$1 AND note=$2 ORDER BY id LIMIT 1`,
      [input.client_id, note],
    );
    if (existing[0]) return { payment: { id: existing[0].id, amount: Number(existing[0].amount) }, href: "/dashboard/finance" };
    const balance = Number(clients[0].balance);
    if (!(balance > 0)) throw conflict("Qarz yo'q");
    const amount = Math.min(input.amount, balance);
    const payment = await payments.record(db, { client_id: input.client_id, amount, method: input.method, note }, userId);
    return { payment: { id: payment.id, amount: Number(payment.amount) }, href: "/dashboard/finance" };
  });
}

async function planVisit(input: { client_id: number; agent_id: number }) {
  return tx(async (db) => {
    const { rows: clients } = await db.query<{ id: number; agent_id: number | null }>(
      `SELECT id, agent_id FROM clients WHERE id=$1 FOR UPDATE`,
      [input.client_id],
    );
    const client = clients[0];
    if (!client) throw notFound("Mijoz topilmadi");
    if (client.agent_id == null || Number(client.agent_id) !== input.agent_id) {
      throw new HttpError(422, "Mijozga bu agent biriktirilmagan");
    }
    await assertAssignee(input.agent_id, ["agent"], db);
    const { rows: today } = await db.query<{ d: string }>(`SELECT current_date::text AS d`);
    const day = today[0].d;
    const { rows: existing } = await db.query<{ id: number; status: string }>(
      `SELECT id, status FROM visits WHERE agent_id=$1 AND client_id=$2 AND planned_at=$3::date`,
      [input.agent_id, input.client_id, day],
    );
    if (existing[0]?.status === "planned") return { visit: existing[0], href: "/dashboard/visits" };
    if (existing[0]) throw conflict("Bu kunga tashrif allaqachon yozilgan");
    const { rows: created } = await db.query<{ id: number; status: string }>(
      `INSERT INTO visits (agent_id, client_id, planned_at) VALUES ($1,$2,$3::date) RETURNING id, status`,
      [input.agent_id, input.client_id, day],
    );
    return { visit: created[0], href: "/dashboard/visits" };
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
