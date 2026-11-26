import * as insights from "../../insights/repository.js";
import type { AgentTool } from "./types.js";

const emptyParams = {
  type: "object" as const,
  properties: {},
  additionalProperties: false,
};

export const financeTools: AgentTool[] = [
  {
    name: "list_overlimit_clients",
    description:
      "Kredit limitidan oshgan mijozlar. Use for: overlimit, kredit limiti, qarzdorlik limitti, who exceeded credit limit, превысил кредитный лимит.",
    parameters: emptyParams,
    execute: async () => {
      const rows = await insights.overlimit();
      return rows.map((c) => ({
        mijoz: c.name,
        balans: c.balance,
        "kredit limiti": c.credit_limit,
      }));
    },
  },
  {
    name: "collection_last_30_days",
    description:
      "Oxirgi 30 kun: sotildi vs undirildi. Use for: collection rate, undirish darajasi, sotildi/undirildi, взыскание.",
    parameters: emptyParams,
    execute: async () => {
      const c = await insights.collection();
      const rate = c.sold > 0 ? (c.collected / c.sold) * 100 : 100;
      return {
        sotildi: c.sold,
        undirildi: c.collected,
        "undirish foizi": Number(rate.toFixed(1)),
      };
    },
  },
];
