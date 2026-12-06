import { auditTools } from "./audit.js";
import { financeTools } from "./finance.js";
import { logisticsTools } from "./logistics.js";
import { salesTools } from "./sales.js";
import { stockTools } from "./stock.js";
import { AGENT_KEYS, type AgentKey, type AgentTool } from "./types.js";

const BY_AGENT: Record<AgentKey, AgentTool[]> = {
  audit: auditTools,
  stock: stockTools,
  finance: financeTools,
  sales: salesTools,
  logistics: logisticsTools,
};

const TOOL_OWNER = new Map<string, AgentKey>();
for (const key of AGENT_KEYS) {
  for (const t of BY_AGENT[key]) TOOL_OWNER.set(t.name, key);
}

export function toolsFor(agent: AgentKey): AgentTool[] {
  return BY_AGENT[agent];
}

export function allTools(): AgentTool[] {
  return AGENT_KEYS.flatMap((k) => BY_AGENT[k]);
}

export function toolByName(name: string): AgentTool | undefined {
  const owner = TOOL_OWNER.get(name);
  return owner ? BY_AGENT[owner].find((t) => t.name === name) : undefined;
}

export function agentForTool(name: string): AgentKey | undefined {
  return TOOL_OWNER.get(name);
}

/** Pick the agent that owns the most used tools in a round. */
export function agentFromToolNames(names: string[], fallback: AgentKey): AgentKey {
  const counts = new Map<AgentKey, number>();
  for (const n of names) {
    const a = TOOL_OWNER.get(n);
    if (a) counts.set(a, (counts.get(a) ?? 0) + 1);
  }
  let best: AgentKey = fallback;
  let bestN = 0;
  for (const [a, n] of counts) {
    if (n > bestN) {
      best = a;
      bestN = n;
    }
  }
  return best;
}

export const AGENT_ROLES: Record<AgentKey, string> = {
  audit: "Inventarizatsiya jadvali, ochiq auditlar, tasdiq kutayotganlar va farqlar.",
  stock: "Tez tugaydigan va sekin/harakatsiz zaxira, tugash prognozi, yaroqlilik muddati.",
  finance: "Debitorlik, kredit limiti va undirish darajasi.",
  sales: "Agent reja bajarilishi, faol bo'lmagan mijozlar, oylik tushum.",
  logistics: "Yetkazish kechikishlari, muvaffaqiyatsizlar, kuryer yuklamasi, ochiq yetkazishlar va reys marshruti hisobi (tartib yozilmaydi).",
};
