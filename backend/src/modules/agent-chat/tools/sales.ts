import * as insights from "../../insights/repository.js";
import type { AgentTool } from "./types.js";

const emptyParams = {
  type: "object" as const,
  properties: {},
  additionalProperties: false,
};

export const salesTools: AgentTool[] = [
  {
    name: "list_agent_pace",
    description: "Sotuv agentlari oylik reja vs tushum. Use for: reja, pace, plan, агент отстаёт.",
    parameters: emptyParams,
    execute: async () => {
      const pace = await insights.agentPace();
      return pace.map((a) => ({
        agent: a.full_name,
        reja: a.plan,
        tushum: a.revenue,
        "reja foizi": a.plan > 0 ? Number(((a.revenue / a.plan) * 100).toFixed(1)) : null,
      }));
    },
  },
  {
    name: "list_dormant_clients",
    description: "21+ kundan buyurtma bermagan mijozlar. Use for: dormant, faol emas, buyurtma bermadi.",
    parameters: emptyParams,
    execute: async () => {
      const rows = await insights.dormantClients();
      return rows.map((c) => {
        const n = Math.floor((Date.now() - new Date(c.last_order).getTime()) / 86_400_000);
        return {
          mijoz: c.name,
          agent: c.agent_name,
          "oxirgi buyurtma": `${n} kun oldin`,
        };
      });
    },
  },
  {
    name: "monthly_revenue_trend",
    description: "Oxirgi 6 yopiq oy tushumi (shipped/delivered). Use for: oylik tushum, revenue trend.",
    parameters: emptyParams,
    execute: async () => {
      const rows = await insights.monthlyRevenue();
      return rows.map((r, i) => ({ oy: i + 1, tushum: r.revenue }));
    },
  },
];
