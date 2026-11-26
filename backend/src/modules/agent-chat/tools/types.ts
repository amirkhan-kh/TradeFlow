export const AGENT_KEYS = ["stock", "finance", "audit", "sales", "logistics"] as const;
export type AgentKey = (typeof AGENT_KEYS)[number];

export type ToolJsonSchema = {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
};

/** One read-only tool the LLM may call. execute must never write. */
export type AgentTool = {
  name: string;
  description: string;
  parameters: ToolJsonSchema;
  execute: (args: Record<string, unknown>) => Promise<unknown>;
};

export type ChatMessage = {
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  tool_call_id?: string;
  name?: string;
  tool_calls?: {
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }[];
};
