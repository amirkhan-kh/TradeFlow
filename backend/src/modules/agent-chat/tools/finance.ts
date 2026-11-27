import * as insights from "../../insights/repository.js";
import type { AgentTool } from "./types.js";

const financeParams = {
  type: "object" as const,
  properties: {
    mijoz: {
      type: "string",
      description: "Mijoz nomi (ILIKE qisman mos). Bo'sh = barcha mijozlar.",
    },
    region: {
      type: "string",
      description: "Region nomi (ILIKE qisman mos). Bo'sh = barcha regionlar.",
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

function financeFilter(args: Record<string, unknown>) {
  const mijoz = typeof args.mijoz === "string" ? args.mijoz.trim() : "";
  const region = typeof args.region === "string" ? args.region.trim() : "";
  const n = Number(args.limit);
  const limit = Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 1), 30) : 15;
  return { client: mijoz || null, region: region || null, limit };
}

function daysAgoLabel(iso: string | null): string {
  if (!iso) return "to'lov yo'q";
  const n = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (n <= 0) return "bugun";
  return `${n} kun oldin`;
}

function overBy(balance: number, limit: number) {
  return Math.max(0, Number(balance) - Number(limit));
}

function utilPct(balance: number, limit: number) {
  if (limit <= 0) return null;
  return Number(((Number(balance) / Number(limit)) * 100).toFixed(1));
}

export const financeTools: AgentTool[] = [
  {
    name: "list_overlimit_clients",
    description:
      "Kredit limitidan oshgan mijozlar (oshgan summa + foiz). Use for: overlimit, kredit limiti, qarzdorlik limitti, who exceeded credit limit, превысил кредитный лимит. Optional: mijoz, region, limit.",
    parameters: financeParams,
    execute: async (args) => {
      const f = financeFilter(args);
      const rows = await insights.overlimit(f);
      return rows.map((c) => ({
        mijoz: c.name,
        region: c.region ?? "—",
        agent: c.agent_name ?? "—",
        balans: Number(c.balance),
        "kredit limiti": Number(c.credit_limit),
        "oshgan summa": overBy(c.balance, c.credit_limit),
        "foydalanish foizi": utilPct(c.balance, c.credit_limit),
      }));
    },
  },
  {
    name: "list_top_debtors",
    description:
      "Eng katta qarzdorlar (balans > 0). Use for: qarzdor, debitorlik, top debt, kim qancha qarzdor, дебиторка. Optional: mijoz, region, limit.",
    parameters: financeParams,
    execute: async (args) => {
      const f = financeFilter(args);
      const rows = await insights.topDebtors(f);
      return rows.map((c) => ({
        mijoz: c.name,
        region: c.region ?? "—",
        agent: c.agent_name ?? "—",
        balans: Number(c.balance),
        "kredit limiti": Number(c.credit_limit),
        "oshgan summa": overBy(c.balance, c.credit_limit),
        "foydalanish foizi": utilPct(c.balance, c.credit_limit),
      }));
    },
  },
  {
    name: "list_stale_debtors",
    description:
      "30+ kun to'lov qilmagan qarzdorlar. Use for: to'lov qilmagan, stale debt, undirish kerak, просрочка оплаты. Optional: mijoz, region, limit.",
    parameters: financeParams,
    execute: async (args) => {
      const f = financeFilter(args);
      const rows = await insights.staleDebtors(f);
      return rows.map((c) => ({
        mijoz: c.name,
        region: c.region ?? "—",
        agent: c.agent_name ?? "—",
        balans: Number(c.balance),
        "kredit limiti": Number(c.credit_limit),
        "oxirgi to'lov": daysAgoLabel(c.last_payment),
      }));
    },
  },
  {
    name: "collection_last_30_days",
    description:
      "Oxirgi 30 kun: sotildi vs undirildi + umumiy debitorlik. Use for: collection rate, undirish darajasi, sotildi/undirildi, debitorlik, взыскание.",
    parameters: { type: "object" as const, properties: {}, additionalProperties: false },
    execute: async () => {
      const c = await insights.collection();
      const rate = c.sold > 0 ? (c.collected / c.sold) * 100 : 100;
      return {
        sotildi: Number(c.sold),
        undirildi: Number(c.collected),
        "undirish foizi": Number(rate.toFixed(1)),
        "umumiy debitorlik": Number(c.receivables),
        "limitdan oshganlar": Number(c.overlimit_count),
      };
    },
  },
];
