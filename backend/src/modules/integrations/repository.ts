import { pool, tx, type Db } from "../../core/db.js";
import type { Config } from "./types.js";

export interface IntegrationRow {
  id: number;
  provider: string;
  name: string;
  config: Config;
  events: string[];
  token: string;
  active: boolean;
  last_sync_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface JobRow {
  id: number;
  integration_id: number;
  event: string;
  payload: unknown;
  attempts: number;
}

export async function list() {
  const { rows } = await pool.query(
    `SELECT i.*,
       COUNT(j.*) FILTER (WHERE j.status = 'pending')::int AS pending_jobs,
       COUNT(j.*) FILTER (WHERE j.status = 'failed')::int AS failed_jobs,
       COUNT(j.*) FILTER (WHERE j.status = 'done' AND j.done_at >= now() - interval '1 day')::int AS sent_today
     FROM integrations i LEFT JOIN integration_jobs j ON j.integration_id = i.id
     GROUP BY i.id ORDER BY i.created_at`,
  );
  return rows as (IntegrationRow & { pending_jobs: number; failed_jobs: number; sent_today: number })[];
}

export async function get(id: number) {
  const { rows } = await pool.query<IntegrationRow>(`SELECT * FROM integrations WHERE id = $1`, [id]);
  return rows[0];
}

export async function byToken(token: string) {
  const { rows } = await pool.query<IntegrationRow>(`SELECT * FROM integrations WHERE token = $1 AND active`, [token]);
  return rows[0];
}

export async function activeOf(providers: string[]) {
  const { rows } = await pool.query<IntegrationRow>(`SELECT * FROM integrations WHERE active AND provider = ANY($1) ORDER BY id`, [providers]);
  return rows;
}

export async function insert(i: Pick<IntegrationRow, "provider" | "name" | "config" | "events" | "token" | "active">) {
  const { rows } = await pool.query<IntegrationRow>(
    `INSERT INTO integrations (provider, name, config, events, token, active) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [i.provider, i.name, i.config, i.events, i.token, i.active],
  );
  return rows[0];
}

export async function update(id: number, i: Pick<IntegrationRow, "name" | "config" | "events" | "active">) {
  const { rows } = await pool.query<IntegrationRow>(
    `UPDATE integrations SET name=$2, config=$3, events=$4, active=$5 WHERE id=$1 RETURNING *`,
    [id, i.name, i.config, i.events, i.active],
  );
  return rows[0];
}

export async function remove(id: number) {
  const { rowCount } = await pool.query(`DELETE FROM integrations WHERE id = $1`, [id]);
  return Boolean(rowCount);
}

export async function setToken(id: number, token: string) {
  const { rows } = await pool.query<IntegrationRow>(`UPDATE integrations SET token=$2 WHERE id=$1 RETURNING *`, [id, token]);
  return rows[0];
}

export async function markResult(id: number, error: string | null, synced = false) {
  await pool.query(
    `UPDATE integrations SET last_error = $2, last_sync_at = CASE WHEN $3 THEN now() ELSE last_sync_at END WHERE id = $1`,
    [id, error, synced],
  );
}

export async function jobs(id: number) {
  const { rows } = await pool.query(
    `SELECT id, event, status, attempts, last_error, created_at, done_at, next_run_at FROM integration_jobs
     WHERE integration_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [id],
  );
  return rows;
}

export async function retryJob(id: number, jobId: number) {
  const { rowCount } = await pool.query(
    `UPDATE integration_jobs SET status='pending', attempts=0, next_run_at=now(), last_error=NULL
     WHERE id=$2 AND integration_id=$1 AND status='failed'`,
    [id, jobId],
  );
  return Boolean(rowCount);
}

export async function calls(id: number) {
  const { rows } = await pool.query(
    `SELECT k.*, c.name AS client_name, l.name AS lead_name FROM calls k
     LEFT JOIN clients c ON c.id = k.client_id LEFT JOIN leads l ON l.id = k.lead_id
     WHERE k.integration_id = $1 ORDER BY k.created_at DESC LIMIT 50`,
    [id],
  );
  return rows;
}

export async function getLink(id: number, entity: string, entityId: number) {
  const { rows } = await pool.query<{ external_id: string }>(
    `SELECT external_id FROM integration_links WHERE integration_id=$1 AND entity=$2 AND entity_id=$3`,
    [id, entity, entityId],
  );
  return rows[0]?.external_id;
}

export async function setLink(id: number, entity: string, entityId: number, externalId: string) {
  await pool.query(
    `INSERT INTO integration_links (integration_id, entity, entity_id, external_id) VALUES ($1,$2,$3,$4)
     ON CONFLICT (integration_id, entity, entity_id) DO UPDATE SET external_id = EXCLUDED.external_id`,
    [id, entity, entityId, externalId],
  );
}

/** Leases due jobs for 5 minutes so parallel workers never send the same job twice. */
export function claimDue(limit: number) {
  return tx(async (db) => {
    const { rows } = await db.query<JobRow>(
      `UPDATE integration_jobs SET next_run_at = now() + interval '5 minutes'
       WHERE id IN (
         SELECT j.id FROM integration_jobs j JOIN integrations i ON i.id = j.integration_id
         WHERE j.status = 'pending' AND j.next_run_at <= now() AND i.active
         ORDER BY j.id LIMIT $1 FOR UPDATE OF j SKIP LOCKED)
       RETURNING id, integration_id, event, payload, attempts`,
      [limit],
    );
    return rows;
  });
}

export async function finishJob(jobId: number) {
  await pool.query(`UPDATE integration_jobs SET status='done', done_at=now(), last_error=NULL, attempts=attempts+1 WHERE id=$1`, [jobId]);
}

export interface TelegramLinkRow {
  id: number;
  client_id: number;
  client_name: string;
  agent_id: number | null;
  code: string;
  chat_id: string | null;
  state: "idle" | "warehouse" | "lines";
  warehouse_id: number | null;
  draft: unknown;
  linked_at: string | null;
}

const LINK_COLS = `l.id, l.client_id, c.name AS client_name, c.agent_id, l.code, l.chat_id::text AS chat_id,
  l.state, l.warehouse_id, l.draft, l.linked_at`;

export async function telegramLinks(integrationId: number) {
  const { rows } = await pool.query<TelegramLinkRow>(
    `SELECT ${LINK_COLS} FROM telegram_links l JOIN clients c ON c.id = l.client_id
     WHERE l.integration_id = $1 ORDER BY l.created_at DESC LIMIT 100`,
    [integrationId],
  );
  return rows;
}

export async function telegramByClient(db: Db, integrationId: number, clientId: number) {
  const { rows } = await db.query<TelegramLinkRow>(
    `SELECT ${LINK_COLS} FROM telegram_links l JOIN clients c ON c.id = l.client_id
     WHERE l.integration_id = $1 AND l.client_id = $2 FOR UPDATE OF l`,
    [integrationId, clientId],
  );
  return rows[0];
}

export async function telegramInsert(db: Db, integrationId: number, clientId: number, code: string, clientName: string) {
  const { rows } = await db.query<TelegramLinkRow>(
    `INSERT INTO telegram_links (integration_id, client_id, code) VALUES ($1,$2,$3)
     ON CONFLICT DO NOTHING
     RETURNING id, client_id, $4::text AS client_name, NULL::int AS agent_id, code, chat_id::text AS chat_id,
       state, warehouse_id, draft, linked_at`,
    [integrationId, clientId, code, clientName],
  );
  return rows[0];
}

export async function telegramByCode(db: Db, integrationId: number, code: string) {
  const { rows } = await db.query<TelegramLinkRow>(
    `SELECT ${LINK_COLS} FROM telegram_links l JOIN clients c ON c.id = l.client_id
     WHERE l.integration_id = $1 AND l.code = $2 FOR UPDATE OF l`,
    [integrationId, code],
  );
  return rows[0];
}

export async function telegramByChat(db: Db, integrationId: number, chatId: number) {
  const { rows } = await db.query<TelegramLinkRow>(
    `SELECT ${LINK_COLS} FROM telegram_links l JOIN clients c ON c.id = l.client_id
     WHERE l.integration_id = $1 AND l.chat_id = $2::bigint FOR UPDATE OF l`,
    [integrationId, chatId],
  );
  return rows[0];
}

export async function telegramClearChat(db: Db, integrationId: number, chatId: number, exceptId: number) {
  await db.query(
    `UPDATE telegram_links
     SET chat_id = NULL, state = 'idle', warehouse_id = NULL, draft = '{}'::jsonb, linked_at = NULL
     WHERE integration_id = $1 AND chat_id = $2::bigint AND id <> $3`,
    [integrationId, chatId, exceptId],
  );
}

export async function telegramBind(db: Db, id: number, chatId: number) {
  await db.query(
    `UPDATE telegram_links
     SET chat_id = $2::bigint, linked_at = now(), state = 'idle', warehouse_id = NULL, draft = '{}'::jsonb
     WHERE id = $1`,
    [id, chatId],
  );
}

export async function telegramSet(db: Db, id: number, state: TelegramLinkRow["state"], warehouseId: number | null, draft: unknown) {
  await db.query(`UPDATE telegram_links SET state=$2, warehouse_id=$3, draft=$4::jsonb WHERE id=$1`, [
    id,
    state,
    warehouseId,
    JSON.stringify(draft),
  ]);
}

/** Inserts the update first. The loser of a retry waits, then reads the winner's reply. */
export async function telegramClaim(db: Db, integrationId: number, updateId: number) {
  const inserted = await db.query(
    `INSERT INTO telegram_updates (integration_id, update_id, reply) VALUES ($1,$2,'') ON CONFLICT DO NOTHING RETURNING update_id`,
    [integrationId, updateId],
  );
  const { rows } = await db.query<{ reply: string }>(
    `SELECT reply FROM telegram_updates WHERE integration_id=$1 AND update_id=$2 FOR UPDATE`,
    [integrationId, updateId],
  );
  return { owner: inserted.rows.length > 0, reply: rows[0]?.reply ?? "" };
}

export async function telegramReply(db: Db, integrationId: number, updateId: number, reply: string) {
  await db.query(`UPDATE telegram_updates SET reply=$3 WHERE integration_id=$1 AND update_id=$2`, [integrationId, updateId, reply]);
}

export async function failJob(jobId: number, error: string, final: boolean, retryInSec: number) {
  await pool.query(
    `UPDATE integration_jobs SET attempts = attempts + 1, last_error = $2,
       status = CASE WHEN $3 THEN 'failed' ELSE 'pending' END,
       next_run_at = now() + make_interval(secs => $4)
     WHERE id = $1`,
    [jobId, error, final, retryInSec],
  );
}
