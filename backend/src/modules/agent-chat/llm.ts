import { config } from "../../core/config.js";
import { HttpError } from "../../core/http.js";
import type { AgentTool, ChatMessage } from "./tools/types.js";

type OpenAiTool = {
  type: "function";
  function: { name: string; description: string; parameters: AgentTool["parameters"] };
};

type ChoiceMessage = {
  role: "assistant";
  content: string | null;
  tool_calls?: {
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }[];
};

export type LlmResult = {
  message: ChoiceMessage;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

export type ToolChoice = "auto" | "required" | "none";

function toOpenAiTools(tools: AgentTool[]): OpenAiTool[] {
  return tools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

/** Deterministic mock: first turn requests every tool once; second turn summarizes JSON. */
export async function mockComplete(messages: ChatMessage[], tools: AgentTool[]): Promise<LlmResult> {
  const hasToolResults = messages.some((m) => m.role === "tool");
  if (!hasToolResults && tools.length > 0) {
    return {
      message: {
        role: "assistant",
        content: null,
        tool_calls: tools.map((t, i) => ({
          id: `mock_${i}_${t.name}`,
          type: "function",
          function: { name: t.name, arguments: "{}" },
        })),
      },
    };
  }
  const toolPayloads = messages.filter((m) => m.role === "tool").map((m) => m.content);
  const lines: string[] = [];
  for (const raw of toolPayloads) {
    try {
      const parsed = JSON.parse(raw ?? "null") as unknown;
      if (Array.isArray(parsed)) {
        if (parsed.length === 0) {
          lines.push("Ro'yxat bo'sh.");
          continue;
        }
        for (const row of parsed.slice(0, 8)) {
          if (row && typeof row === "object") {
            lines.push(
              Object.entries(row as Record<string, unknown>)
                .map(([k, v]) => `${k}: ${v}`)
                .join(", "),
            );
          }
        }
        if (parsed.length > 8) lines.push(`…va yana ${parsed.length - 8} ta`);
      } else if (parsed && typeof parsed === "object") {
        lines.push(
          Object.entries(parsed as Record<string, unknown>)
            .map(([k, v]) => `${k}: ${v}`)
            .join(", "),
        );
      }
    } catch {
      lines.push("Ma'lumot olindi.");
    }
  }
  return {
    message: {
      role: "assistant",
      content:
        lines.length > 0
          ? `Natija:\n${lines.join("\n")}\n\nAmal bajarilmaydi — bu savol-javob.`
          : "Ma'lumot topilmadi. Qayta so'rang.",
    },
  };
}

function assertConfigured(): void {
  if (config.llmProvider === "gemini" && !config.geminiApiKey) {
    throw new HttpError(503, "LLM sozlanmagan — GEMINI_API_KEY kerak (tekin: aistudio.google.com/apikey)");
  }
  if (config.llmProvider === "openrouter" && !config.openRouterApiKey) {
    throw new HttpError(503, "LLM sozlanmagan — OPENROUTER_API_KEY kerak");
  }
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (config.llmProvider === "gemini") {
    headers.Authorization = `Bearer ${config.geminiApiKey}`;
  } else if (config.llmProvider === "openrouter") {
    headers.Authorization = `Bearer ${config.openRouterApiKey}`;
    headers["HTTP-Referer"] = "https://tradeflow.local";
    headers["X-Title"] = "TradeFlow Agent Chat";
  }
  return headers;
}

const RETRIES = 3;
const RETRY_STATUSES = new Set([429, 503]);

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function networkDownMessage(): string {
  if (config.llmProvider === "ollama") {
    return "Ollama ishlamayapti — ollama serve va model yuklang (masalan: ollama pull qwen2.5)";
  }
  if (config.llmProvider === "gemini") {
    return "Gemini ga ulanib bo'lmadi — internetni tekshiring";
  }
  return "LLM ga ulanib bo'lmadi — internetni tekshiring";
}

/** Map provider HTTP status / body → short Uzbek message (no secrets). */
function httpFailMessage(status: number, body: string): string {
  const lower = body.toLowerCase();
  if (status === 401 || status === 403 || /api[_ ]?key|permission|unauthorized|forbidden/.test(lower)) {
    if (config.llmProvider === "gemini") {
      return "Gemini kaliti noto'g'ri yoki ruxsat yo'q — GEMINI_API_KEY ni tekshiring (aistudio.google.com/apikey)";
    }
    return "LLM kaliti noto'g'ri yoki ruxsat yo'q";
  }
  if (status === 429 || /rate.?limit|quota|resource.?exhausted/.test(lower)) {
    return "LLM limiti to'ldi — bir daqiqadan keyin qayta urinib ko'ring";
  }
  if (
    status === 503 ||
    /high demand|unavailable|temporarily|overloaded|try again later/.test(lower)
  ) {
    return "Gemini hozir band (yuqori yuk) — bir daqiqadan keyin qayta urinib ko'ring";
  }
  if (status === 404) {
    return "LLM modeli topilmadi — LLM_MODEL ni tekshiring";
  }
  return "LLM javob bermadi";
}

/**
 * Free cloud Gemini (default) / optional Ollama / OpenRouter.
 * All use OpenAI-compatible /chat/completions + tool calling.
 */
export async function complete(
  messages: ChatMessage[],
  tools: AgentTool[],
  toolChoice: ToolChoice = "auto",
): Promise<LlmResult> {
  if (config.llmMock) return mockComplete(messages, tools);
  assertConfigured();

  const url = `${config.llmBaseUrl.replace(/\/$/, "")}/chat/completions`;
  const useTools = tools.length > 0 && toolChoice !== "none";
  const payload = JSON.stringify({
    model: config.llmModel,
    messages,
    tools: useTools ? toOpenAiTools(tools) : undefined,
    tool_choice: useTools ? toolChoice : undefined,
    temperature: 0.2,
    max_tokens: 1200,
  });

  let lastStatus = 0;
  let lastBody = "";

  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: authHeaders(),
        body: payload,
        signal: AbortSignal.timeout(60_000),
      });
    } catch (err) {
      console.error("LLM fetch failed", config.llmProvider, url, err);
      throw new HttpError(503, networkDownMessage());
    }

    if (res.ok) {
      const data = (await res.json()) as {
        choices?: { message?: ChoiceMessage }[];
        usage?: LlmResult["usage"];
      };
      const message = data.choices?.[0]?.message;
      if (!message) throw new HttpError(502, "LLM javob bermadi");
      return { message, usage: data.usage };
    }

    lastStatus = res.status;
    lastBody = await res.text().catch(() => "");
    console.error("LLM error", config.llmProvider, res.status, lastBody.slice(0, 500));

    if (RETRY_STATUSES.has(res.status) && attempt < RETRIES) {
      await sleep(700 * attempt);
      continue;
    }
    break;
  }

  throw new HttpError(502, httpFailMessage(lastStatus, lastBody));
}
