import { tx, type Db } from "../../core/db.js";
import { conflict, HttpError, notFound } from "../../core/http.js";
import { changeBalance } from "../clients/repository.js";
import * as bonusRules from "../bonuses/repository.js";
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
  partner_id?: number | null;
  client_request_id?: string | null;
  items: { product_id: number; quantity: number; line_kind?: LineKind; unit_name?: string }[];
}

export type CreateResult = {
  order: NonNullable<Awaited<ReturnType<typeof repo.get>>> | repo.OrderRow;
  replay: boolean;
};

async function assertPartner(db: Db, partnerId: number | null | undefined) {
  if (partnerId == null) return null;
  const { rows } = await db.query<{ id: number; active: boolean }>(`SELECT id, active FROM partners WHERE id=$1`, [partnerId]);
  const partner = rows[0];
  if (!partner) throw notFound("Hamkor topilmadi");
  if (!partner.active) throw new HttpError(422, "Hamkor topilmadi yoki faol emas");
  return Number(partner.id);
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

function capBonus(discountPct: number, bonusPct: number) {
  const room = Math.max(0, round(100 - discountPct));
  return Math.min(Math.max(0, round(bonusPct)), room);
}

interface DraftLine {
  product_id: number;
  quantity: number;
  price: number;
  line_kind: LineKind;
  unit_name?: string;
}

/** `quantity` in, base pieces out. Price becomes the price of one base piece. */
async function toBase(db: Db, lines: DraftLine[]): Promise<repo.ItemRow[]> {
  if (!lines.length) return [];
  const ids = [...new Set(lines.map((line) => line.product_id))];
  const { rows } = await db.query<{ id: number; unit: string; factor: number }>(
    `SELECT p.id, p.unit, COALESCE(u.factor, 1)::int AS factor
     FROM products p LEFT JOIN units u ON u.name = p.unit
     WHERE p.id = ANY($1::int[])`,
    [ids],
  );
  const products = new Map(rows.map((row) => [Number(row.id), row]));
  const stored: repo.ItemRow[] = [];
  for (const line of lines) {
    const product = products.get(line.product_id);
    if (!product) throw new HttpError(422, `Tovar #${line.product_id} topilmadi yoki faol emas`);
    const name = line.unit_name?.trim() || product.unit;
    const { rows: units } = await db.query<{ name: string; factor: number }>(`SELECT name, factor FROM units WHERE name=$1 AND active`, [name]);
    const unit = units[0];
    if (!unit) throw new HttpError(422, "O'lchov birligi topilmadi yoki faol emas");
    const entered = Number(line.quantity);
    const productFactor = Number(product.factor) || 1;
    stored.push({
      product_id: line.product_id,
      quantity: entered * Number(unit.factor),
      entered_qty: entered,
      unit_name: unit.name,
      price: round(Number(line.price) / productFactor),
      line_kind: line.line_kind,
    });
  }
  return stored;
}

/** Sale lines only. One rule per product. The typed quantity is what `min_qty` sees. */
async function matchedBonus(db: Db, lines: { product_id: number; quantity: number; entered_qty?: number | null; line_kind?: LineKind }[]) {
  const gifts = new Map<number, number>();
  let bonusPct = 0;
  for (const line of lines) {
    if ((line.line_kind ?? "sale") !== "sale") continue;
    const rule = await bonusRules.bestForSale(db, line.product_id, Number(line.entered_qty ?? line.quantity));
    if (!rule) continue;
    if (rule.kind === "discount") bonusPct += Number(rule.discount_pct);
    else if (rule.bonus_product_id != null && rule.bonus_qty != null) {
      const id = Number(rule.bonus_product_id);
      gifts.set(id, (gifts.get(id) ?? 0) + Number(rule.bonus_qty));
    }
  }
  return { gifts, bonusPct };
}

/**
 * Create already writes the gift and the percent. Confirm inserts a missing gift once
 * and does not add the percent a second time. A short gift reserve rolls this back.
 */
async function ensureBonus(db: Db, order: repo.OrderRow) {
  if (order.type !== "sale") return null;
  const lines = await repo.items(db, order.id);
  const { gifts, bonusPct } = await matchedBonus(db, lines);
  const applied = capBonus(Number(order.discount_pct), bonusPct);
  const have = new Set(lines.filter((line) => line.line_kind === "bonus").map((line) => Number(line.product_id)));
  let added = false;
  for (const [productId, quantity] of gifts) {
    if (have.has(productId)) continue;
    const [gift] = await toBase(db, [{ product_id: productId, quantity, price: 0, line_kind: "bonus" }]);
    await repo.insertItem(db, order.id, gift);
    added = true;
  }
  if (!added && applied === Number(order.bonus_discount_pct ?? 0)) return null;
  const subtotal = round(
    lines.filter((line) => (line.line_kind ?? "sale") === "sale").reduce((sum, line) => sum + Number(line.quantity) * Number(line.price), 0),
  );
  const total = Math.max(0, round(subtotal * (1 - (Number(order.discount_pct) + applied) / 100)));
  await repo.setBonus(db, order.id, applied, subtotal, total);
  return { bonus_discount_pct: applied, subtotal, total };
}

/** `db` joins the caller's transaction. Without it, the order is its own transaction. */
export async function create(input: CreateOrderInput, userId: number, db?: Db): Promise<CreateResult> {
  const requestId = input.client_request_id?.trim() || null;
  if (requestId && !db) {
    const existingId = await repo.findIdByClientRequest(requestId);
    if (existingId != null) return { order: (await repo.get(existingId))!, replay: true };
  }

  const run = async (db: Db): Promise<{ order: repo.OrderRow; replay: boolean }> => {
    if (requestId) {
      const existingId = await repo.findIdByClientRequest(requestId, db);
      if (existingId != null) {
        const { rows } = await db.query<repo.OrderRow>(`SELECT * FROM orders WHERE id=$1`, [existingId]);
        return { order: rows[0], replay: true };
      }
    }
    const { rows } = await db.query<{ balance: number; credit_limit: number; price_list_id: number | null }>(
      `SELECT balance, credit_limit, price_list_id FROM clients WHERE id=$1 FOR UPDATE`,
      [input.client_id],
    );
    const client = rows[0];
    if (!client) throw notFound("Mijoz topilmadi");
    if (!(await warehouses.isActive(db, input.warehouse_id))) throw new HttpError(422, "Ombor topilmadi yoki faol emas");
    const partnerId = await assertPartner(db, input.partner_id);
    await assertAssignee(input.agent_id, ["agent"], db);
    const type = input.type;
    if (type === "sale") {
      if (input.return_reason_id) throw new HttpError(422, "Sotuv buyurtmasida qaytarish sababi bo'lmaydi");
    } else {
      if (!input.return_reason_id) throw new HttpError(422, "Qaytarish sababi kerak");
      const reason = await db.query(`SELECT 1 FROM return_reasons WHERE id=$1 AND active`, [input.return_reason_id]);
      if (!reason.rowCount) throw new HttpError(422, "Qaytarish sababi topilmadi");
    }

    const merged = new Map<string, { product_id: number; quantity: number; line_kind: LineKind; unit_name?: string }>();
    for (const item of input.items) {
      const line_kind = lineKind(type, item.line_kind);
      const unit_name = item.unit_name?.trim() || "";
      const key = `${line_kind}:${item.product_id}:${unit_name}`;
      const prev = merged.get(key);
      if (prev) prev.quantity += item.quantity;
      else merged.set(key, { product_id: item.product_id, quantity: item.quantity, line_kind, unit_name: unit_name || undefined });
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
    const bonus = type === "sale" ? await matchedBonus(db, lines) : { gifts: new Map<number, number>(), bonusPct: 0 };
    const bonusDiscountPct = type === "sale" ? capBonus(input.discount_pct, bonus.bonusPct) : 0;
    const converted = await toBase(db, lines);
    const giftLines = await toBase(
      db,
      [...bonus.gifts].map(([product_id, quantity]) => ({ product_id, quantity, price: 0, line_kind: "bonus" as const })),
    );
    const stored = [...converted, ...giftLines];

    const sum = (kind?: LineKind) =>
      round(converted.filter((line) => !kind || line.line_kind === kind).reduce((s, line) => s + line.quantity * line.price, 0));
    const subtotal = type === "exchange" ? round(sum("replace") - sum("return")) : type === "shelf_return" ? -sum() : sum();
    const total =
      type === "exchange"
        ? round(round(sum("replace") * (1 - input.discount_pct / 100)) - sum("return"))
        : type === "shelf_return"
          ? round(subtotal * (1 - input.discount_pct / 100))
          : Math.max(0, round(subtotal * (1 - (input.discount_pct + bonusDiscountPct) / 100)));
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
        bonus_discount_pct: bonusDiscountPct,
        partner_id: partnerId,
        client_request_id: requestId,
        subtotal,
        total,
        note: input.note,
      },
      stored,
    );
    await emit(db, "order.created", () => orderPayload(db, order.id));
    return { order, replay: false };
  };

  try {
    if (db) return run(db);
    const { order, replay } = await tx(run);
    if (replay) return { order: (await repo.get(order.id))!, replay: true };
    return { order: (await repo.get(order.id))!, replay: false };
  } catch (err) {
    const pg = err as { code?: string; constraint?: string };
    if (requestId && pg.code === "23505" && pg.constraint?.includes("client_request")) {
      const existingId = await repo.findIdByClientRequest(requestId);
      if (existingId != null) return { order: (await repo.get(existingId))!, replay: true };
    }
    throw err;
  }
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
  let current = order;
  if (order.status === input.status) {
    // A second failed-delivery restock sees `returned` and writes nothing.
    // Repeating any other status is a conflict, so a second ship is not a silent success.
    if (input.status === "returned") return order;
    throw conflict("Holat allaqachon shunday");
  }
  const blocked = transitionError(order.type, order.status, input.status);
  if (blocked) throw conflict(blocked);
  if (input.status === "confirmed") {
    const patch = await ensureBonus(db, order);
    if (patch) current = { ...order, ...patch };
  }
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
  return { ...current, status: input.status };
}

export function changeStatus(id: number, input: StatusInput, userId: number) {
  return tx((db) => applyStatus(db, id, input, userId));
}

/** Sets or clears the partner. Stock, money and status stay put. */
export async function setPartner(id: number, partnerId: number | null) {
  await tx(async (db) => {
    const order = await repo.lock(db, id);
    if (!order) throw notFound("Buyurtma topilmadi");
    await assertPartner(db, partnerId);
    await repo.setPartner(db, id, partnerId);
  });
  return repo.get(id);
}

/** Why this status step is refused. `null` means the state machine allows it. Same status is an error here. `applyStatus` no-ops a second `returned` before calling this, and rejects every other repeat with this message. */
export function transitionError(type: OrderType, from: OrderStatus, to: OrderStatus): string | null {
  if (from === to) return "Holat allaqachon shunday";
  if (!transitions[from].includes(to)) return `"${from}" holatidan "${to}" holatiga o'tib bo'lmaydi`;
  if (type !== "sale" && to === "returned") return "Qaytarish va almashtirishni yetkazish rad etishi orqali qaytarib bo'lmaydi";
  return null;
}
