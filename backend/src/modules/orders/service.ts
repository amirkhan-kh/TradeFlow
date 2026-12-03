import { tx, type Db } from "../../core/db.js";
import { conflict, HttpError, notFound } from "../../core/http.js";
import { changeBalance } from "../clients/repository.js";
import { resolvePrices } from "../price-lists/repository.js";
import * as deliveries from "../deliveries/repository.js";
import { emit, orderPayload } from "../integrations/events.js";
import * as stock from "../stock/repository.js";
import { assertAssignee } from "../users/service.js";
import * as warehouses from "../warehouses/repository.js";
import * as repo from "./repository.js";
import type { LineKind, OrderStatus, OrderType } from "./repository.js";

export interface CreateOrderInput {
  client_id: number;
  warehouse_id: number;
  agent_id?: number | null;
  discount_pct: number;
  note?: string;
  type: OrderType;
  return_reason_id?: number | null;
  items: { product_id: number; quantity: number; line_kind?: LineKind }[];
}

const round = (n: number) => Math.round(n * 100) / 100;

function lineKind(type: OrderType, raw: LineKind | undefined): LineKind {
  if (type === "sale") {
    if (raw && raw !== "sale") throw new HttpError(422, "Sotuv qatorida faqat sotuv tovari");
    return "sale";
  }
  if (type === "shelf_return") {
    if (raw && raw !== "return") throw new HttpError(422, "Qaytarish qatorida faqat qaytariladigan tovar");
    return "return";
  }
  if (raw !== "return" && raw !== "replace") throw new HttpError(422, "Almashtirish qatorida tur kerak");
  return raw;
}

/** `db` joins the caller's transaction. Without it, the order is its own transaction. */
export async function create(input: CreateOrderInput, userId: number, db?: Db) {
  const run = async (db: Db) => {
    const { rows } = await db.query<{ balance: number; credit_limit: number; price_list_id: number | null }>(
      `SELECT balance, credit_limit, price_list_id FROM clients WHERE id=$1 FOR UPDATE`,
      [input.client_id],
    );
    const client = rows[0];
    if (!client) throw notFound("Mijoz topilmadi");
    if (!(await warehouses.isActive(db, input.warehouse_id))) throw new HttpError(422, "Ombor topilmadi yoki faol emas");
    await assertAssignee(input.agent_id, ["agent"], db);
    const type = input.type;
    if (type === "sale") {
      if (input.return_reason_id) throw new HttpError(422, "Sotuv buyurtmasida qaytarish sababi bo'lmaydi");
    } else {
      if (!input.return_reason_id) throw new HttpError(422, "Qaytarish sababi kerak");
      const reason = await db.query(`SELECT 1 FROM return_reasons WHERE id=$1 AND active`, [input.return_reason_id]);
      if (!reason.rowCount) throw new HttpError(422, "Qaytarish sababi topilmadi");
    }

    const merged = new Map<string, { product_id: number; quantity: number; line_kind: LineKind }>();
    for (const item of input.items) {
      const line_kind = lineKind(type, item.line_kind);
      const key = `${line_kind}:${item.product_id}`;
      const prev = merged.get(key);
      if (prev) prev.quantity += item.quantity;
      else merged.set(key, { product_id: item.product_id, quantity: item.quantity, line_kind });
    }
    if (type === "exchange") {
      const kinds = new Set([...merged.values()].map((line) => line.line_kind));
      if (!kinds.has("return") || !kinds.has("replace")) {
        throw new HttpError(422, "Almashtirishda qaytariladigan va beriladigan tovar kerak");
      }
    }
    const priceMap = await resolvePrices(db, [...new Set([...merged.values()].map((line) => line.product_id))], client.price_list_id);
    const lines = [...merged.values()].map((line) => {
      const price = priceMap.get(line.product_id);
      if (price === undefined) throw new HttpError(422, `Tovar #${line.product_id} topilmadi yoki faol emas`);
      return { ...line, price: Number(price) };
    });

    const sum = (kind?: LineKind) =>
      round(lines.filter((line) => !kind || line.line_kind === kind).reduce((s, line) => s + line.quantity * line.price, 0));
    const subtotal = type === "exchange" ? round(sum("replace") - sum("return")) : type === "shelf_return" ? -sum() : sum();
    const total =
      type === "exchange"
        ? round(round(sum("replace") * (1 - input.discount_pct / 100)) - sum("return"))
        : round(subtotal * (1 - input.discount_pct / 100));
    if ((type === "sale" || (type === "exchange" && total > 0)) && client.credit_limit > 0 && client.balance + total > client.credit_limit) {
      throw conflict("Mijozning kredit limiti oshib ketadi. Avval qarzni undiring.");
    }

    const order = await repo.insert(
      db,
      {
        client_id: input.client_id,
        warehouse_id: input.warehouse_id,
        agent_id: input.agent_id ?? userId,
        type,
        return_reason_id: type === "sale" ? null : input.return_reason_id,
        discount_pct: input.discount_pct,
        subtotal,
        total,
        note: input.note,
      },
      lines,
    );
    await emit(db, "order.created", () => orderPayload(db, order.id));
    return order;
  };
  return db ? run(db) : tx(run);
}

const transitions: Record<OrderStatus, OrderStatus[]> = {
  new: ["confirmed", "cancelled"],
  confirmed: ["shipped", "cancelled"],
  shipped: ["delivered", "returned"],
  delivered: [],
  cancelled: [],
  returned: [],
};

export interface StatusInput {
  status: OrderStatus;
  courier_id?: number | null;
  vehicle?: string;
}

/** Order state machine; stock + client balance move in the same transaction. */
export async function applyStatus(db: Db, id: number, input: StatusInput, userId: number | null, at?: Date) {
  const order = await repo.lock(db, id);
  if (!order) throw notFound("Buyurtma topilmadi");
  if (order.status === input.status) {
    // A second failed-delivery restock sees `returned` and writes nothing.
    // Repeating any other status is a conflict, so a second ship is not a silent success.
    if (input.status === "returned") return order;
    throw conflict("Holat allaqachon shunday");
  }
  const blocked = transitionError(order.type, order.status, input.status);
  if (blocked) throw conflict(blocked);
  const lines = await repo.items(db, id);
  const leaving = lines.filter((line) => line.line_kind !== "return");

  if (input.status === "confirmed") {
    for (const l of leaving) await stock.reserve(db, order.warehouse_id, l.product_id, l.quantity);
  }
  if (input.status === "cancelled" && order.status === "confirmed") {
    for (const l of leaving) await stock.release(db, order.warehouse_id, l.product_id, l.quantity);
  }
  if (input.status === "shipped") {
    if (order.type !== "shelf_return") await assertAssignee(input.courier_id, ["courier"], db);
    for (const l of leaving) {
      const slices = await stock.consumeReserved(db, order.warehouse_id, l.product_id, l.quantity);
      await stock.recordMovement(db, {
        type: "out",
        warehouse_id: order.warehouse_id,
        product_id: l.product_id,
        quantity: l.quantity,
        reference: order.number,
        user_id: userId,
        lot_id: slices.length === 1 && slices[0].qty === l.quantity ? slices[0].id : null,
        created_at: at,
      });
    }
    const coming = new Map<number, number>();
    for (const l of lines) {
      if (l.line_kind !== "return") continue;
      coming.set(l.product_id, (coming.get(l.product_id) ?? 0) + Number(l.quantity));
    }
    for (const [productId, quantity] of coming) {
      await stock.add(db, order.warehouse_id, productId, quantity);
      await stock.recordMovement(db, {
        type: "in",
        warehouse_id: order.warehouse_id,
        product_id: productId,
        quantity,
        reference: order.number,
        note: "Javondan qaytarildi",
        user_id: userId,
        idempotency_key: `return:${order.id}:${productId}`,
        created_at: at,
      });
    }
    await changeBalance(db, order.client_id, Number(order.total));
    if (order.type !== "shelf_return") {
      await deliveries.ensure(db, order.id, input.courier_id ?? null, input.vehicle ?? null, at);
    }
  }
  if (input.status === "delivered" && order.type !== "shelf_return") {
    await deliveries.markDelivered(db, order.id, at);
  }
  if (input.status === "returned") {
    const delivery = await deliveries.lockByOrder(db, id);
    if (!delivery) throw notFound("Yetkazish topilmadi");
    if (delivery.status === "delivered") throw conflict("Yetkazilgan buyurtmani omborga qaytarib bo'lmaydi");

    const { rowCount } = await db.query(`SELECT 1 FROM clients WHERE id=$1 FOR UPDATE`, [order.client_id]);
    if (!rowCount) throw notFound("Mijoz topilmadi");

    const qty = new Map<number, number>();
    for (const l of lines) qty.set(l.product_id, (qty.get(l.product_id) ?? 0) + Number(l.quantity));
    for (const [productId, quantity] of qty) {
      await stock.add(db, order.warehouse_id, productId, quantity);
      await stock.recordMovement(db, {
        type: "in",
        warehouse_id: order.warehouse_id,
        product_id: productId,
        quantity,
        reference: order.number,
        note: "Omborga qaytarildi",
        user_id: userId,
        idempotency_key: `restock:${order.id}:${productId}`,
      });
    }
    await changeBalance(db, order.client_id, -Number(order.total));
    await deliveries.markFailed(db, delivery.id);
  }

  await repo.setStatus(db, id, input.status, at);
  await emit(db, "order.status_changed", () => orderPayload(db, id, order.status));
  return { ...order, status: input.status };
}

export function changeStatus(id: number, input: StatusInput, userId: number) {
  return tx((db) => applyStatus(db, id, input, userId));
}

/** Why this status step is refused. `null` means the state machine allows it. Same status is an error here. `applyStatus` no-ops a second `returned` before calling this, and rejects every other repeat with this message. */
export function transitionError(type: OrderType, from: OrderStatus, to: OrderStatus): string | null {
  if (from === to) return "Holat allaqachon shunday";
  if (!transitions[from].includes(to)) return `"${from}" holatidan "${to}" holatiga o'tib bo'lmaydi`;
  if (type !== "sale" && to === "returned") return "Qaytarish va almashtirishni yetkazish rad etishi orqali qaytarib bo'lmaydi";
  return null;
}
