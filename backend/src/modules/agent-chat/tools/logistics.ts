import * as insights from "../../insights/repository.js";
import type { AgentTool } from "./types.js";

const emptyParams = {
  type: "object" as const,
  properties: {},
  additionalProperties: false,
};

export const logisticsTools: AgentTool[] = [
  {
    name: "delivery_delays_summary",
    description: "Kechikkan va muvaffaqiyatsiz yetkazishlar soni. Use for: kechikish, failed delivery, yetkazilmadi.",
    parameters: emptyParams,
    execute: async () => {
      const rows = await insights.lateDeliveries();
      const r = rows[0] ?? { count: 0, failed: 0 };
      return {
        kechikkan: Number(r.count),
        muvaffaqiyatsiz: Number(r.failed),
      };
    },
  },
];
