export type Severity = "high" | "medium" | "low";

export type InsightAction =
  | {
      type: "create_audit";
      label: string;
      warehouse_id: number;
      auditor_id?: number | null;
    }
  | {
      type: "assign_courier";
      label: string;
      delivery_id: number;
      courier_id: number;
    }
  | {
      type: "draft_trip";
      label: string;
      delivery_ids: number[];
      courier_id: number;
      warehouse_id: number | null;
    }
  | {
      type: "plan_visit";
      label: string;
      client_id: number;
      agent_id: number;
    }
  | {
      type: "record_payment";
      label: string;
      client_id: number;
      amount: number;
      method: "cash" | "card" | "transfer";
    }
  | {
      type: "transfer_stock";
      label: string;
      product_id: number;
      from_warehouse_id: number;
      to_warehouse_id: number;
      quantity: number;
    }
  | {
      type: "restock_failed";
      label: string;
      delivery_id: number;
    };

export type LogisticsProposal = Extract<InsightAction, { type: "assign_courier" | "draft_trip" }> & { detail: string };

export type ChatProposal = InsightAction & { detail: string };

export function actionBody(action: InsightAction | LogisticsProposal) {
  if (action.type === "create_audit") {
    return {
      agent: "audit" as const,
      type: action.type,
      warehouse_id: action.warehouse_id,
      auditor_id: action.auditor_id ?? null,
    };
  }
  if (action.type === "assign_courier") {
    return {
      agent: "logistics" as const,
      type: action.type,
      delivery_id: action.delivery_id,
      courier_id: action.courier_id,
    };
  }
  if (action.type === "plan_visit") {
    return {
      agent: "sales" as const,
      type: action.type,
      client_id: action.client_id,
      agent_id: action.agent_id,
    };
  }
  if (action.type === "record_payment") {
    return {
      agent: "finance" as const,
      type: action.type,
      client_id: action.client_id,
      amount: action.amount,
      method: action.method,
    };
  }
  if (action.type === "restock_failed") {
    return { agent: "logistics" as const, type: action.type, delivery_id: action.delivery_id };
  }
  if (action.type === "transfer_stock") {
    return {
      agent: "stock" as const,
      type: action.type,
      product_id: action.product_id,
      from_warehouse_id: action.from_warehouse_id,
      to_warehouse_id: action.to_warehouse_id,
      quantity: action.quantity,
    };
  }
  return {
    agent: "logistics" as const,
    type: action.type,
    delivery_ids: action.delivery_ids,
    courier_id: action.courier_id,
    warehouse_id: action.warehouse_id ?? null,
  };
}

export interface Finding {
  key: string;
  severity: Severity;
  title: string;
  detail: string;
  href: string;
  action: InsightAction | null;
}

export interface InsightAgent {
  key: "stock" | "finance" | "audit" | "sales" | "logistics";
  name: string;
  role: string;
  findings: Finding[];
}

export interface InsightsData {
  generated_at: string;
  forecast_next_month: number;
  agents: InsightAgent[];
}
