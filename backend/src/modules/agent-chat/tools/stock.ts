import * as insights from "../../insights/repository.js";
import type { AgentTool } from "./types.js";

const stockParams = {
  type: "object" as const,
  properties: {
    ombor: {
      type: "string",
      description: "Ombor nomi (ILIKE qisman mos). Bo'sh = barcha omborlar.",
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

function stockFilter(args: Record<string, unknown>) {
  const raw = typeof args.ombor === "string" ? args.ombor.trim() : "";
  const n = Number(args.limit);
  const limit = Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 1), 30) : 15;
  return { warehouse: raw || null, limit };
}

function daysAgoLabel(iso: string | null): string {
  if (!iso) return "chiqim yo'q";
  const n = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (n <= 0) return "bugun";
  return `${n} kun oldin`;
}

function reorderQty(daily: number, available: number) {
  return Math.round(Math.max(0, daily * 21 - available));
}

export const stockTools: AgentTool[] = [
  {
    name: "list_low_stock_cover",
    description:
      "Tez tugaydigan / kam qoldiq / min_stock dan past mahsulotlar. Use for: tez tugaydi, kam qoldiq, low stock, min stock, запас кончается. Optional: ombor, limit.",
    parameters: stockParams,
    execute: async (args) => {
      const f = stockFilter(args);
      const [cover, mins] = await Promise.all([
        insights.stockCover({ warehouse: f.warehouse, limit: 200 }),
        insights.belowMinStock(f),
      ]);

      type Row = {
        mahsulot: string;
        ombor: string;
        qoldiq: number;
        "kunlik chiqim": number;
        "yetarli kunlar": number | null;
        "tavsiya buyurtma": number;
        "min stock": number;
        signal: string;
      };
      const byKey = new Map<string, Row>();

      for (const c of cover) {
        const daily = Number(c.daily);
        const available = Number(c.available);
        const days = daily > 0 ? Number((available / daily).toFixed(1)) : null;
        const minStock = Number(c.min_stock);
        const lowCover = days == null || days < 10;
        const belowMin = minStock > 0 && available <= minStock;
        if (!lowCover && !belowMin) continue;
        const signals = [lowCover ? "kam qoplam" : null, belowMin ? "min stock" : null].filter(Boolean);
        byKey.set(`${c.name}::${c.warehouse_name}`, {
          mahsulot: c.name,
          ombor: c.warehouse_name,
          qoldiq: available,
          "kunlik chiqim": Number(daily.toFixed(2)),
          "yetarli kunlar": days,
          "tavsiya buyurtma": reorderQty(daily, available),
          "min stock": minStock,
          signal: signals.join(", "),
        });
      }

      for (const m of mins) {
        const key = `${m.name}::${m.warehouse_name}`;
        if (byKey.has(key)) continue;
        const available = Number(m.available);
        byKey.set(key, {
          mahsulot: m.name,
          ombor: m.warehouse_name,
          qoldiq: available,
          "kunlik chiqim": 0,
          "yetarli kunlar": null,
          "tavsiya buyurtma": 0,
          "min stock": Number(m.min_stock),
          signal: "min stock",
        });
      }

      return [...byKey.values()]
        .sort((a, b) => ((a["yetarli kunlar"] as number | null) ?? 0) - ((b["yetarli kunlar"] as number | null) ?? 0))
        .slice(0, f.limit);
    },
  },
  {
    name: "list_slow_stock",
    description:
      "Sekin tugaydigan / harakatsiz (o'lik) zaxira: 30 kunda chiqim yo'q yoki 60+ kunlik qoplam. Use for: sekin tugaydi, o'lik zaxira, harakatsiz, dead stock, неликвиды, залежалый. Optional: ombor, limit.",
    parameters: stockParams,
    execute: async (args) => {
      const f = stockFilter(args);
      const rows = await insights.slowStock(f);
      return rows.map((c) => {
        const daily = Number(c.daily);
        const days = daily > 0 ? Number((Number(c.available) / daily).toFixed(1)) : null;
        return {
          mahsulot: c.name,
          ombor: c.warehouse_name,
          qoldiq: Number(c.available),
          "kunlik chiqim": Number(daily.toFixed(2)),
          "yetarli kunlar": days,
          "oxirgi chiqim": daysAgoLabel(c.last_out),
        };
      });
    },
  },
  {
    name: "list_expiring_products",
    description:
      "Yaroqlilik muddati 45 kun ichida tugaydigan mahsulotlar (ombor bo'yicha). Use for: muddat, yaroqlilik, expires, срок годности. Optional: ombor, limit.",
    parameters: stockParams,
    execute: async (args) => {
      const f = stockFilter(args);
      const rows = await insights.expiring(f);
      return rows.map((e) => ({
        mahsulot: e.name,
        ombor: e.warehouse_name,
        "yaroqlilik muddati": e.expires_at,
        qoldiq: e.units,
      }));
    },
  },
];
