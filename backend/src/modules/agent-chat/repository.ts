import { pool } from "../../core/db.js";
import type { AgentKey } from "./tools/types.js";

const PROMPT_MAX = 2000;
const REPLY_MAX = 4000;

export async function insertLog(input: {
  user_id: number;
  agent: AgentKey;
  prompt: string;
  reply: string;
  tool_rounds: number;
}) {
  await pool.query(
    `INSERT INTO agent_chat_logs (user_id, agent, prompt, reply, tool_rounds)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      input.user_id,
      input.agent,
      input.prompt.slice(0, PROMPT_MAX),
      input.reply.slice(0, REPLY_MAX),
      input.tool_rounds,
    ],
  );
}
