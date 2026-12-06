import { randomBytes } from "node:crypto";
import { z } from "zod";
import { tx, type Db } from "../../../core/db.js";
import { HttpError, notFound } from "../../../core/http.js";
import { get, ledger } from "../../clients/repository.js";
import { create } from "../../orders/service.js";
import { request } from "../net.js";
import * as repo from "../repository.js";
import type { IntegrationRow, TelegramLinkRow } from "../repository.js";
import { ctxOf } from "../service.js";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const HELP = "Buyurtma — yangi buyurtma\nAkt — akt sverki\nTayyor — buyurtmani yuborish\nBekor — qoralamani o'chirish\nQator: SKU miqdor";

const ALIAS: Record<string, string> = {
  start: "start",
  buyurtma: "buyurtma",
  order: "buyurtma",
  akt: "akt",
  sverka: "akt",
  tayyor: "tayyor",
  done: "tayyor",
  bekor: "bekor",
  cancel: "bekor",
  yordam: "yordam",
  help: "yordam",
};

const updateSchema = z
  .object({
    update_id: z.number().int().nonnegative(),
    message: z
      .object({
        text: z.string().max(4096).optional(),
        chat: z.object({ id: z.number().int() }).optional(),
      })
      .optional(),
  })
  .passthrough();

interface DraftLine {
  sku: string;
  qty: number;
}

interface Draft {
  offer?: number[];
  lines: DraftLine[];
}

function newCode() {
  const bytes = randomBytes(8);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

function money(n: number) {
  const rounded = Math.round(Number(n));
  const sign = rounded < 0 ? "-" : "";
  const grouped = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${sign}${grouped} so'm`;
}

function draftOf(raw: unknown): Draft {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { lines: [] };
  const body = raw as Partial<Draft>;
  const lines = Array.isArray(body.lines)
    ? body.lines.filter((line): line is DraftLine => !!line && typeof line.sku === "string" && Number.isInteger(line.qty))
    : [];
  const offer = Array.isArray(body.offer) ? body.offer.map(Number).filter((id) => Number.isInteger(id)) : undefined;
  return { offer, lines };
}

function parseCommand(text: string) {
  const trimmed = text.trim();
  const slash = trimmed.match(/^\/([a-z]+)(?:@\w+)?(?:\s+([\s\S]+))?$/i);
  if (slash) {
    const name = ALIAS[slash[1].toLowerCase()] ?? slash[1].toLowerCase();
    return { name, arg: (slash[2] ?? "").trim() };
  }
  const lower = trimmed.toLowerCase();
  if (lower === "akt sverki") return { name: "akt", arg: "" };
  const name = ALIAS[lower];
  return name ? { name, arg: "" } : { name: "", arg: trimmed };
}

function dayOf(at: unknown) {
  const date = at instanceof Date ? at : new Date(String(at));
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

async function aktText(clientId: number) {
  const [client, rows] = await Promise.all([get(clientId), ledger(clientId)]);
  if (!client) return "Mijoz topilmadi";
  const lines = (rows as { kind: string; ref: string; debit: number; credit: number; at: unknown }[]).slice(0, 30).map((row) => {
    const side = Number(row.debit) > 0 ? `debet ${money(row.debit)}` : `kredit ${money(row.credit)}`;
    const label = row.kind === "order" ? row.ref : `to'lov ${row.ref}`;
    return `${dayOf(row.at)} ${label} — ${side}`;
  });
  const more = rows.length > 30 ? "\n…" : "";
  const body = lines.length ? lines.join("\n") : "Harakat yo'q.";
  return `Akt sverki — ${client.name}\nBalans: ${money(client.balance)}\n${body}${more}`;
}

function lineHelp(name: string) {
  return `Ombor: ${name}\nQator: SKU miqdor\nTayyor: /tayyor\nBekor: /bekor`;
}

async function startOrder(db: Db, link: TelegramLinkRow) {
  const { rows } = await db.query<{ id: number; code: string; name: string }>(
    `SELECT id, code, name FROM warehouses WHERE active ORDER BY name LIMIT 30`,
  );
  if (!rows.length) return "Faol ombor yo'q.";
  if (rows.length === 1) {
    await repo.telegramSet(db, link.id, "lines", rows[0].id, { lines: [] });
    return lineHelp(rows[0].name);
  }
  await repo.telegramSet(db, link.id, "warehouse", null, { offer: rows.map((row) => row.id), lines: [] });
  const list = rows.map((row, index) => `${index + 1}. ${row.name} (${row.code})`).join("\n");
  return `Ombor tanlang:\n${list}\nRaqam yoki kod yozing.`;
}

async function pickWarehouse(db: Db, link: TelegramLinkRow, text: string) {
  const draft = draftOf(link.draft);
  const trimmed = text.trim();
  let chosen: { id: number; name: string } | undefined;
  if (/^\d{1,2}$/.test(trimmed) && draft.offer) {
    const id = draft.offer[Number(trimmed) - 1];
    if (id) {
      const { rows } = await db.query<{ id: number; name: string }>(`SELECT id, name FROM warehouses WHERE id=$1 AND active`, [id]);
      chosen = rows[0];
    }
  }
  if (!chosen) {
    const { rows } = await db.query<{ id: number; name: string }>(
      `SELECT id, name FROM warehouses WHERE active AND lower(code) = lower($1) LIMIT 1`,
      [trimmed],
    );
    chosen = rows[0];
  }
  if (!chosen) return "Ombor topilmadi. Raqam yoki kod yozing.";
  await repo.telegramSet(db, link.id, "lines", chosen.id, { lines: [] });
  return lineHelp(chosen.name);
}

async function addLine(db: Db, link: TelegramLinkRow, text: string) {
  const match = text.trim().match(/^(\S+)\s+(?:x|×|\*)?\s*(\d{1,6})$/i);
  if (!match) return "Qator: SKU miqdor. Masalan: ABC 2";
  const sku = match[1];
  const qty = Number(match[2]);
  if (qty < 1) return "Miqdor musbat bo'lishi kerak.";
  const product = await db.query(`SELECT 1 FROM products WHERE active AND lower(sku) = lower($1) LIMIT 1`, [sku]);
  if (!product.rows.length) return `Tovar topilmadi: ${sku}`;
  const draft = draftOf(link.draft);
  const hit = draft.lines.find((line) => line.sku.toLowerCase() === sku.toLowerCase());
  if (hit) hit.qty += qty;
  else {
    if (draft.lines.length >= 30) return "Juda ko'p qator. /tayyor bosing.";
    draft.lines.push({ sku, qty });
  }
  await repo.telegramSet(db, link.id, "lines", link.warehouse_id, { lines: draft.lines });
  return `Qo'shildi: ${sku} × ${qty}. Jami qator: ${draft.lines.length}. /tayyor`;
}

async function finish(db: Db, link: TelegramLinkRow) {
  if (link.state !== "lines" || !link.warehouse_id) return "Avval /buyurtma";
  const draft = draftOf(link.draft);
  if (!draft.lines.length) return "Tovar qo'shilmagan. Qator: SKU miqdor";
  const wanted = draft.lines.map((line) => line.sku.toLowerCase());
  const { rows } = await db.query<{ id: number; sku: string }>(
    `SELECT id, sku FROM products WHERE active AND lower(sku) = ANY($1::text[])`,
    [wanted],
  );
  const bySku = new Map(rows.map((row) => [row.sku.toLowerCase(), row.id]));
  const missing = draft.lines.filter((line) => !bySku.has(line.sku.toLowerCase())).map((line) => line.sku);
  if (missing.length) return `Tovar topilmadi: ${missing.join(", ")}`;

  let userId = link.agent_id;
  if (!userId) {
    const admin = await db.query<{ id: number }>(`SELECT id FROM users WHERE role = 'admin' AND active ORDER BY id LIMIT 1`);
    userId = admin.rows[0]?.id ?? null;
  }
  if (!userId) return "Buyurtmani yozadigan xodim topilmadi.";

  try {
    const { order } = await create(
      {
        client_id: link.client_id,
        warehouse_id: link.warehouse_id,
        agent_id: link.agent_id,
        discount_pct: 0,
        type: "sale",
        note: "Telegram",
        items: draft.lines.map((line) => ({ product_id: bySku.get(line.sku.toLowerCase())!, quantity: line.qty })),
      },
      userId,
      db,
    );
    await repo.telegramSet(db, link.id, "idle", null, { lines: [] });
    return `Buyurtma ${order.number} qabul qilindi.\nSumma: ${money(Number(order.total))}\nHolat: yangi`;
  } catch (err) {
    if (err instanceof HttpError) return err.message;
    throw err;
  }
}

async function cancel(db: Db, link: TelegramLinkRow) {
  if (link.state === "idle") return "Qoralama yo'q.";
  await repo.telegramSet(db, link.id, "idle", null, { lines: [] });
  return "Qoralama bekor qilindi.";
}

async function bind(db: Db, integrationId: number, chatId: number, code: string) {
  const link = await repo.telegramByCode(db, integrationId, code.trim().toUpperCase());
  if (!link) return "Kod topilmadi.";
  await repo.telegramClearChat(db, integrationId, chatId, link.id);
  await repo.telegramBind(db, link.id, chatId);
  return `Ulandi: ${link.client_name}\n${HELP}`;
}

async function linked(db: Db, link: TelegramLinkRow, text: string) {
  const { name, arg } = parseCommand(text);
  if (name === "buyurtma") return startOrder(db, link);
  if (name === "akt") return aktText(link.client_id);
  if (name === "yordam" || name === "start") return `Siz ulangansiz: ${link.client_name}\n${HELP}`;
  if (name === "bekor") return cancel(db, link);
  if (name === "tayyor") return finish(db, link);
  if (link.state === "warehouse" && !name) return pickWarehouse(db, link, arg);
  if (link.state === "lines" && !name) return addLine(db, link, arg);
  return "Buyruq tushunarsiz. /yordam";
}

async function converse(db: Db, integrationId: number, chatId: number, text: string) {
  if (!text.trim()) return "Matn yuboring. /yordam";
  const { name, arg } = parseCommand(text);
  if (name === "start" && arg) return bind(db, integrationId, chatId, arg);
  const link = await repo.telegramByChat(db, integrationId, chatId);
  if (!link) return "Bu chat ulanmagan. Kodni yuboring: /start KOD";
  return linked(db, link, text);
}

async function apply(db: Db, integrationId: number, updateId: number, chatId: number | undefined, text: string) {
  const claim = await repo.telegramClaim(db, integrationId, updateId);
  if (!claim.owner) return claim.reply;
  const reply = chatId === undefined ? "" : await converse(db, integrationId, chatId, text);
  await repo.telegramReply(db, integrationId, updateId, reply);
  return reply;
}

function present(row: TelegramLinkRow) {
  return {
    id: row.id,
    client_id: row.client_id,
    client_name: row.client_name,
    code: row.code,
    chat_id: row.chat_id,
    linked_at: row.linked_at,
  };
}

export async function listLinks(integrationId: number) {
  const row = await repo.get(integrationId);
  if (!row || row.provider !== "telegram") throw notFound("Integratsiya topilmadi");
  return { items: (await repo.telegramLinks(integrationId)).map(present) };
}

export async function issueCode(integrationId: number, clientId: number) {
  const row = await repo.get(integrationId);
  if (!row || row.provider !== "telegram") throw notFound("Integratsiya topilmadi");
  return tx(async (db) => {
    const client = await db.query<{ name: string }>(`SELECT name FROM clients WHERE id=$1`, [clientId]);
    if (!client.rows[0]) throw notFound("Mijoz topilmadi");
    const existing = await repo.telegramByClient(db, integrationId, clientId);
    if (existing) return present(existing);
    for (let attempt = 0; attempt < 5; attempt++) {
      const inserted = await repo.telegramInsert(db, integrationId, clientId, newCode(), client.rows[0].name);
      if (inserted) return present(inserted);
      const again = await repo.telegramByClient(db, integrationId, clientId);
      if (again) return present(again);
    }
    throw new HttpError(409, "Kod yaratilmadi");
  });
}

/** Webhook body is a Telegram Update. The reply is returned even when Telegram itself is unreachable. */
export async function handleTelegram(row: IntegrationRow, body: unknown) {
  const update = updateSchema.parse(body);
  const chatId = update.message?.chat?.id;
  const text = update.message?.text ?? "";
  const reply = await tx((db) => apply(db, row.id, update.update_id, chatId, text));
  const token = ctxOf(row).ctx.config.bot_token;
  if (token && chatId !== undefined && reply) {
    try {
      await request(`https://api.telegram.org/bot${token}/sendMessage`, {
        json: { chat_id: chatId, text: reply.slice(0, 4096), disable_web_page_preview: true },
        timeoutMs: 2000,
      });
    } catch {
      /* The order is already saved. Telegram delivery is best-effort. */
    }
  }
  return { ok: true as const, reply };
}
