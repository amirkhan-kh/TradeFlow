-- LLM agent chat logs (Q&A only; truncated for cost/debug).
CREATE TABLE IF NOT EXISTS agent_chat_logs (
  id            BIGSERIAL PRIMARY KEY,
  user_id       INT NOT NULL REFERENCES users(id),
  agent         TEXT NOT NULL CHECK (agent IN ('stock','finance','audit','sales','logistics')),
  prompt        TEXT NOT NULL,
  reply         TEXT NOT NULL,
  tool_rounds   INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS agent_chat_logs_user_created_idx
  ON agent_chat_logs (user_id, created_at DESC);
