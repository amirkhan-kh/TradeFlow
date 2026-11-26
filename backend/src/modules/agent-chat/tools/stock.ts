import * as insights from "../../insights/repository.js";
import type { AgentTool } from "./types.js";

const emptyParams = {
  type: "object" as const,
  properties: {},
  additionalProperties: false,
};

function daysAgoLabel(iso: string | null): string {
  if (!iso) return "chiqim yo'q";
  const n = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (n <= 0) return "bugun";
  return `${n} kun oldin`;
}

export const stockTools: AgentTool[] = [
  {
    name: "list_low_stock_cover",
    description:
      "Tez tugaydigan / kam qoldiq mahsulotlar (10 kundan kam zaxira). Use for: tez tugaydi, kam qoldiq, low stock, запас кончается.",
    parameters: emptyParams,
    execute: async () => {
      const cover = await insights.stockCover();
      return cover
        .map((c) => {
          const daily = Number(c.daily);
          const days = daily > 0 ? Number((Number(c.available) / daily).toFixed(1)) : null;
          return {
            mahsulot: c.name,
            ombor: c.warehouse_name,
            qoldiq: Number(c.available),
            "kunlik chiqim": Number(daily.toFixed(2)),
            "yetarli kunlar": days,
          };
        })
        .filter((c) => c["yetarli kunlar"] == null || (c["yetarli kunlar"] as number) < 10)
        .sort((a, b) => ((a["yetarli kunlar"] as number | null) ?? 0) - ((b["yetarli kunlar"] as number | null) ?? 0))
        .slice(0, 15);
    },
  },
  {
    name: "list_slow_stock",
    description:
      "Sekin tugaydigan / harakatsiz (o'lik) zaxira: 30 kunda chiqim yo'q yoki 60+ kunlik qoplam. Use for: sekin tugaydi, o'lik zaxira, harakatsiz, dead stock, неликвиды, залежалый.",
    parameters: emptyParams,
    execute: async () => {
      const rows = await insights.slowStock();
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
      "Yaroqlilik muddati 45 kun ichida tugaydigan mahsulotlar. Use for: muddat, yaroqlilik, expires, срок годности.",
    parameters: emptyParams,
    execute: async () => {
      const rows = await insights.expiring();
      return rows.map((e) => ({
        mahsulot: e.name,
        "yaroqlilik muddati": e.expires_at,
        qoldiq: e.units,
      }));
    },
  },
];
