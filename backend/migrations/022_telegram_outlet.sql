-- Outlet Telegram bot: one link code per client, one chat, a draft order, and a stored webhook reply.

CREATE TABLE telegram_links (
  id             SERIAL PRIMARY KEY,
  integration_id INTEGER NOT NULL REFERENCES integrations(id) ON DELETE CASCADE,
  client_id      INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  code           TEXT NOT NULL UNIQUE,
  chat_id        BIGINT,
  state          TEXT NOT NULL DEFAULT 'idle' CHECK (state IN ('idle', 'warehouse', 'lines')),
  warehouse_id   INTEGER REFERENCES warehouses(id),
  draft          JSONB NOT NULL DEFAULT '{}',
  linked_at      TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (integration_id, client_id)
);

CREATE UNIQUE INDEX telegram_links_chat_idx ON telegram_links (integration_id, chat_id) WHERE chat_id IS NOT NULL;

-- Claimed before the order write, so a retried Telegram update does not create a second order.
CREATE TABLE telegram_updates (
  integration_id INTEGER NOT NULL REFERENCES integrations(id) ON DELETE CASCADE,
  update_id      BIGINT NOT NULL,
  reply          TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (integration_id, update_id)
);
