import * as insights from "../../insights/repository.js";
import type { AgentTool } from "./types.js";

const emptyParams = {
  type: "object" as const,
  properties: {},
  additionalProperties: false,
};

function daysSince(iso: string | null): number | null {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

export const auditTools: AgentTool[] = [
  {
    name: "list_stale_warehouses",
    description: "Audit kerak bo'lgan omborlar (ochiq audit yo'q; oxirgi > 30 kun yoki hech). Use for: stale, inventarizatsiya kerak.",
    parameters: emptyParams,
    execute: async () => {
      const rows = await insights.staleWarehouses();
      return rows.map((w) => ({
        ombor: w.name,
        "oxirgi audit": w.last_audit ? `${daysSince(w.last_audit)} kun oldin` : "hech o'tkazilmagan",
      }));
    },
  },
  {
    name: "list_stuck_audits",
    description: "3+ kundan beri ochiq (in_progress) auditlar. Use for: stuck, tiqilib qolgan audit.",
    parameters: emptyParams,
    execute: async () => {
      const rows = await insights.stuckAudits();
      return rows.map((a) => ({
        "audit raqami": a.number,
        ombor: a.warehouse_name,
        "ochiq kunlar": daysSince(a.created_at),
      }));
    },
  },
  {
    name: "list_pending_approval_audits",
    description: "Tugagan, menejer tasdiqini kutayotgan auditlar. Use for: pending approve, tasdiq.",
    parameters: emptyParams,
    execute: async () => {
      const rows = await insights.pendingApproval();
      return rows.map((a) => ({
        "audit raqami": a.number,
        ombor: a.warehouse_name,
      }));
    },
  },
  {
    name: "list_audit_variances",
    description: "Oxirgi 60 kundagi farqli (kamomad/ortiqcha) auditlar. Use for: variance, farq, kamomad.",
    parameters: emptyParams,
    execute: async () => {
      const rows = await insights.auditVariance();
      return rows.map((a) => ({
        "audit raqami": a.number,
        ombor: a.warehouse_name,
        farq: a.variance,
      }));
    },
  },
];
