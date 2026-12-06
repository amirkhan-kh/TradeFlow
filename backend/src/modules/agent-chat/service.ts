import { LANGS, type Lang } from "../../core/i18n.js";
import { HttpError } from "../../core/http.js";
import { logisticsProposals, salesProposals } from "../insights/service.js";
import { complete } from "./llm.js";
import { assertChatRate } from "./rate-limit.js";
import { detectAgent } from "./route.js";
import * as repo from "./repository.js";
import { AGENT_ROLES, agentFromToolNames, allTools, toolByName, toolsFor } from "./tools/registry.js";
import type { AgentKey, AgentTool, ChatMessage } from "./tools/types.js";

const MAX_ROUNDS = 5;
const RESULT_MAX = 12_000;

export type ChatAgent = AgentKey | "auto";

const LANG_NAME: Record<string, string> = {
  uz: "o'zbek (lotin)",
  "uz-Cyrl": "o'zbek (kirill)",
  ru: "rus",
  en: "english",
  ky: "qirg'iz",
};

function systemPrompt(agent: AgentKey | "multi", langHint: string, tools: AgentTool[]): string {
  const lang = LANG_NAME[langHint] ?? langHint;
  const toolList = tools.map((t) => `- ${t.name}: ${t.description}`).join("\n");
  const role =
    agent === "multi"
      ? "Siz TradeFlow aqlli yordamchisisiz. Savolga mos tool(lar)ni chaqiring (audit/moliya/ombor/sotuv/logistika)."
      : `Siz TradeFlow «${agent}» agentisiz. Rol: ${AGENT_ROLES[agent]}`;

  return [
    role,
    "Login qilgan firmaning DB ma'lumotlari — faqat tool orqali. Boshqa firmadan fakt olib kelmang.",
    "Faqat o'qish / maslahat. Yozish amallarini bajarmang.",
    "HAR DOIM kerakli tool(lar)ni chaqiring. «Tool yo'q» / «boshqa agentga murojaat» demang — pastdagi tool'lar mavjud.",
    `Ichki tool'lar (faqat chaqirish uchun; foydalanuvchiga NOMINI YOZMANG):\n${toolList}`,
    "JAVOB QOIDASI: foydalanuvchi IT emas. Tool nomi, JSON kaliti, product_id, snake_case, kod so'zi YOZILMASIN.",
    "Faqat odam tushunadigan matn: mahsulot/ombor/mijoz/agent NOMI, oddiy raqamlar, «kun», «foiz», «so'm».",
    "Masalan: «Coca-Cola 1L — Markaziy omborda 3 kunlik zaxira» — TO'G'RI. «list_low_stock_cover: days_cover=3» — NOTO'G'RI.",
    `Javob tili: ${lang}. Foydalanuvchi boshqa tilda yozsa — o'sha tilda. Qisqa, aniq.`,
  ].join("\n");
}

function truncateJson(value: unknown): string {
  const raw = JSON.stringify(value);
  if (raw.length <= RESULT_MAX) return raw;
  return raw.slice(0, RESULT_MAX) + "…[truncated]";
}

async function runTool(name: string, argsRaw: string): Promise<{ name: string; content: string }> {
  const tool = toolByName(name);
  let result: unknown;
  if (!tool) {
    result = { error: `Noma'lum tool: ${name}` };
  } else {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(argsRaw || "{}") as Record<string, unknown>;
    } catch {
      args = {};
    }
    try {
      result = await tool.execute(args);
    } catch (err) {
      result = { error: err instanceof Error ? err.message : "Tool xatosi" };
    }
  }
  return { name, content: truncateJson(result) };
}

async function forceTools(tools: AgentTool[]): Promise<ChatMessage[]> {
  const calls = tools.map((t, i) => ({
    id: `auto_${i}_${t.name}`,
    type: "function" as const,
    function: { name: t.name, arguments: "{}" },
  }));
  const assistant: ChatMessage = { role: "assistant", content: "", tool_calls: calls };
  const results: ChatMessage[] = [];
  for (const call of calls) {
    const out = await runTool(call.function.name, "{}");
    results.push({
      role: "tool",
      tool_call_id: call.id,
      name: out.name,
      content: out.content,
    });
  }
  return [assistant, ...results];
}

/**
 * Resolve agent + tools.
 * Explicit hint (UI dropdown) wins; `auto` uses keyword detect, else all tools.
 */
function resolvePack(question: string, hint: ChatAgent): { agent: AgentKey; tools: AgentTool[]; mode: "single" | "multi" } {
  if (hint !== "auto") return { agent: hint, tools: toolsFor(hint), mode: "single" };
  const detected = detectAgent(question);
  if (detected) return { agent: detected, tools: toolsFor(detected), mode: "single" };
  return { agent: "audit", tools: allTools(), mode: "multi" };
}

export async function chat(input: {
  agent: ChatAgent;
  messages: { role: "user" | "assistant"; content: string }[];
  userId: number;
  lang: string;
}) {
  assertChatRate(input.userId);

  const lastUser = [...input.messages].reverse().find((m) => m.role === "user");
  if (!lastUser?.content.trim()) throw new HttpError(422, "Savol bo'sh");

  const pack = resolvePack(lastUser.content, input.agent);
  let resolvedAgent = pack.agent;
  const tools = pack.tools;
  const usedToolNames: string[] = [];

  const history: ChatMessage[] = [
    {
      role: "system",
      content: systemPrompt(pack.mode === "multi" ? "multi" : pack.agent, input.lang, tools),
    },
    ...input.messages.slice(-12).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) })),
  ];

  let rounds = 0;
  let forcedTools = false;

  for (let i = 0; i < MAX_ROUNDS; i++) {
    const hasToolResults = history.some((m) => m.role === "tool");
    const toolChoice = !hasToolResults && tools.length > 0 ? "required" : hasToolResults ? "auto" : "none";
    const { message } = await complete(history, tools, toolChoice);
    rounds = i + 1;

    if (message.tool_calls?.length) {
      history.push({
        role: "assistant",
        content: message.content ?? "",
        tool_calls: message.tool_calls,
      });
      for (const call of message.tool_calls) {
        usedToolNames.push(call.function.name);
        const out = await runTool(call.function.name, call.function.arguments || "{}");
        history.push({
          role: "tool",
          tool_call_id: call.id,
          name: out.name,
          content: out.content,
        });
      }
      resolvedAgent = agentFromToolNames(usedToolNames, resolvedAgent);
      continue;
    }

    if (!hasToolResults && tools.length > 0 && !forcedTools) {
      forcedTools = true;
      // Prefer a focused pack if we can detect; avoid dumping every tool on free models.
      const focus = detectAgent(lastUser.content);
      const packTools = focus ? toolsFor(focus) : tools.length <= 6 ? tools : toolsFor("audit");
      if (focus) resolvedAgent = focus;
      const injected = await forceTools(packTools);
      for (const m of injected) {
        if (m.role === "tool" && m.name) usedToolNames.push(m.name);
      }
      history.push(...injected);
      resolvedAgent = agentFromToolNames(usedToolNames, resolvedAgent);
      continue;
    }

    const reply = (message.content ?? "").trim() || "Javob bo'sh qaytdi.";
    if (usedToolNames.length) resolvedAgent = agentFromToolNames(usedToolNames, resolvedAgent);

    await repo.insertLog({
      user_id: input.userId,
      agent: resolvedAgent,
      prompt: lastUser.content,
      reply,
      tool_rounds: rounds,
    });
    const lang = (LANGS as readonly string[]).includes(input.lang) ? (input.lang as Lang) : "uz";
    const actions = resolvedAgent === "logistics"
      ? await logisticsProposals(lang)
      : resolvedAgent === "sales"
        ? await salesProposals(lang)
        : [];
    return {
      reply,
      agent: resolvedAgent,
      tool_rounds: rounds,
      routed: resolvedAgent !== input.agent,
      ...(actions.length ? { actions } : {}),
    };
  }

  throw new HttpError(502, "LLM juda ko'p tool chaqirdi");
}
