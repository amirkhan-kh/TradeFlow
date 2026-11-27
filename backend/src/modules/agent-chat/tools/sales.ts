import * as insights from "../../insights/repository.js";
import type { AgentTool } from "./types.js";

const salesParams = {
  type: "object" as const,
  properties: {
    agent: {
      type: "string",
      description: "Agent to'liq ismi (ILIKE qisman mos). Bo'sh = barcha agentlar.",
    },
    region: {
      type: "string",
      description: "Mijoz region (ILIKE qisman mos). Dormant uchun. Bo'sh = barcha regionlar.",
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

function salesFilter(args: Record<string, unknown>) {
  const agent = typeof args.agent === "string" ? args.agent.trim() : "";
  const region = typeof args.region === "string" ? args.region.trim() : "";
  const n = Number(args.limit);
  const limit = Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 1), 30) : 15;
  return { agent: agent || null, region: region || null, limit };
}

function expectedPct() {
  const now = new Date();
  const day = now.getDate();
  const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return Number(((day / days) * 100).toFixed(1));
}

export const salesTools: AgentTool[] = [
  {
    name: "list_agent_pace",
    description:
      "Sotuv agentlari oylik reja vs tushum (reja foizi, kutilgan foiz, yetishmayotgan). Use for: reja, pace, plan, ortda, агент отстаёт. Optional: agent, limit.",
    parameters: salesParams,
    execute: async (args) => {
      const f = salesFilter(args);
      const expected = expectedPct();
      const pace = await insights.agentPace({ agent: f.agent, limit: f.limit });
      return pace.map((a) => {
        const plan = Number(a.plan);
        const revenue = Number(a.revenue);
        return {
          agent: a.full_name,
          reja: plan,
          tushum: revenue,
          "reja foizi": plan > 0 ? Number(((revenue / plan) * 100).toFixed(1)) : null,
          "kutilgan foiz": expected,
          yetishmayotgan: Math.max(0, plan - revenue),
        };
      });
    },
  },
  {
    name: "list_dormant_clients",
    description:
      "21+ kundan buyurtma bermagan mijozlar. Use for: dormant, faol emas, buyurtma bermadi. Optional: agent, region, limit.",
    parameters: salesParams,
    execute: async (args) => {
      const f = salesFilter(args);
      const rows = await insights.dormantClients(f);
      return rows.map((c) => {
        const kun = Math.floor((Date.now() - new Date(c.last_order).getTime()) / 86_400_000);
        return {
          mijoz: c.name,
          region: c.region || "—",
          agent: c.agent_name ?? "—",
          kun,
          "oxirgi buyurtma": `${kun} kun oldin`,
        };
      });
    },
  },
  {
    name: "monthly_revenue_trend",
    description:
      "Oxirgi 6 yopiq oy + joriy oy MTD tushumi (shipped/delivered). Use for: oylik tushum, revenue trend.",
    parameters: { type: "object" as const, properties: {}, additionalProperties: false },
    execute: async () => {
      const rows = await insights.monthlyRevenue({ include_mtd: true });
      return rows.map((r) => ({
        oy: r.month,
        tushum: Number(r.revenue),
        ...(r.mtd ? { mtd: true } : {}),
      }));
    },
  },
];
