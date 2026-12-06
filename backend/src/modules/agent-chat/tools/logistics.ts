import { HttpError } from "../../../core/http.js";
import * as insights from "../../insights/repository.js";
import * as tripsRepo from "../../trips/repository.js";
import * as trips from "../../trips/service.js";
import type { AgentTool } from "./types.js";

const logisticsParams = {
  type: "object" as const,
  properties: {
    kuryer: {
      type: "string",
      description: "Kuryer F.I.Sh. (ILIKE qisman mos). Bo'sh = barcha kuryerlar.",
    },
    status: {
      type: "string",
      description: "Yetkazish holati: pending | on_route | failed (ro'yxat turiga qarab).",
      enum: ["pending", "on_route", "failed", "delivered"],
    },
    limit: {
      type: "integer",
      description: "Natija limiti (default 15, max 30).",
      minimum: 1,
      maximum: 30,
    },
  },
  additionalProperties: false,
};

function logisticsFilter(args: Record<string, unknown>) {
  const kuryer = typeof args.kuryer === "string" ? args.kuryer.trim() : "";
  const status = typeof args.status === "string" ? args.status.trim() : "";
  const n = Number(args.limit);
  const limit = Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 1), 30) : 15;
  return { courier: kuryer || null, status: status || null, limit };
}

async function openTripIds(limit: number) {
  const [drafts, moving] = await Promise.all([
    tripsRepo.list({ page: 1, limit, status: "draft" }),
    tripsRepo.list({ page: 1, limit, status: "on_route" }),
  ]);
  const ids = [...drafts.items, ...moving.items].map((row) => Number((row as { id: number }).id));
  return [...new Set(ids)].slice(0, limit);
}

export const logisticsTools: AgentTool[] = [
  {
    name: "delivery_delays_summary",
    description:
      "Yetkazish KPI: kechikkan, muvaffaqiyatsiz, ochiq jami, bugun/oy yetkazilgan. Use for: nechta kechikmoqda, failed soni, ochiq yuk, KPI.",
    parameters: { type: "object" as const, properties: {}, additionalProperties: false },
    execute: async () => {
      const rows = await insights.lateDeliveries();
      const r = rows[0] ?? {
        count: 0,
        failed: 0,
        open_total: 0,
        delivered_today: 0,
        delivered_month: 0,
      };
      return {
        kechikkan: Number(r.count),
        muvaffaqiyatsiz: Number(r.failed),
        "ochiq jami": Number(r.open_total),
        "yetkazilgan bugun": Number(r.delivered_today),
        "yetkazilgan oy": Number(r.delivered_month),
      };
    },
  },
  {
    name: "list_late_deliveries",
    description:
      "Kechikkan yetkazishlar ro'yxati (pending/on_route, scheduled_at o'tgan). Use for: qaysilar kechikmoqda, late list, kechikkan buyurtmalar. Optional: kuryer, status, limit.",
    parameters: logisticsParams,
    execute: async (args) => {
      const f = logisticsFilter(args);
      const rows = await insights.lateDeliveryRows(f);
      return rows.map((d) => ({
        mijoz: d.client_name,
        "buyurtma raqami": d.order_number,
        kuryer: d.courier_name ?? "biriktirilmagan",
        holat: d.status,
        reja: d.scheduled_at,
        "kechikkan kun": Number(d.days_late),
      }));
    },
  },
  {
    name: "list_failed_deliveries",
    description:
      "Muvaffaqiyatsiz yetkazishlar: mijoz, kuryer, sabab/note, sana. Use for: failed, yetkazilmadi, muvaffaqiyatsiz. Optional: kuryer, limit.",
    parameters: logisticsParams,
    execute: async (args) => {
      const f = logisticsFilter(args);
      const rows = await insights.failedDeliveryRows(f);
      return rows.map((d) => ({
        mijoz: d.client_name,
        "buyurtma raqami": d.order_number,
        kuryer: d.courier_name ?? "biriktirilmagan",
        sabab: d.note ?? "—",
        reja: d.scheduled_at,
      }));
    },
  },
  {
    name: "courier_open_load",
    description:
      "Kuryer bo'yicha ochiq yuklar (pending + on_route soni). Use for: qaysi kuryerda ko'p, yuklama, assign, courier load. Optional: kuryer, status, limit.",
    parameters: logisticsParams,
    execute: async (args) => {
      const f = logisticsFilter(args);
      const rows = await insights.courierOpenLoad(f);
      return rows.map((c) => ({
        kuryer: c.courier_name,
        ochiq: Number(c.open_count),
        kutilmoqda: Number(c.pending),
        "yo'lda": Number(c.on_route),
      }));
    },
  },
  {
    name: "preview_trip_route",
    description:
      "Reys marshrutini hisoblaydi (km va yangi tartib). Tartibni YOZMAYDI. Use for: optimizatsiya, marshrut, qisqa yo'l, reys tartibi. Optional: reys_id. Bo'sh = ochiq reyslarning dastlabki 3 tasi.",
    parameters: {
      type: "object" as const,
      properties: {
        reys_id: { type: "integer", description: "Reys id. Bo'sh = ochiq reyslar." },
      },
      additionalProperties: false,
    },
    execute: async (args) => {
      const raw = Number(args.reys_id);
      const ids = Number.isInteger(raw) && raw > 0 ? [raw] : await openTripIds(3);
      if (!ids.length) return [];
      const out = [];
      for (const tripId of ids) {
        try {
          const plan = await trips.optimize(tripId);
          out.push({
            reys_id: tripId,
            sabab: plan.reason,
            "oldingi km": plan.distance_before_km,
            "keyingi km": plan.distance_after_km,
            "tejalgan km": plan.saved_km,
            tartib: plan.after.map((stop) => `${stop.position}. ${stop.client_name}`).join(" → "),
          });
        } catch (err) {
          out.push({ reys_id: tripId, xato: err instanceof HttpError ? err.message : "Hisoblab bo'lmadi" });
        }
      }
      return out;
    },
  },
];
