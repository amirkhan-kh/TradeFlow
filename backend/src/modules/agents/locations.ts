import { pool } from "../../core/db.js";
import { HttpError } from "../../core/http.js";

export type PresenceStatus = "online" | "waiting" | "offline" | "sleeping";

/**
 * Presence thresholds from last recorded_at (server clock):
 *   ≤ 2 min  → keep client hint if online|waiting, else online
 *   ≤ 15 min → waiting (unless client said online within window — still waiting after 2m)
 *   ≤ 2 h    → offline
 *   > 2 h    → sleeping
 * Used on GET so map/list stay accurate even if the device stopped pinging.
 */
const ONLINE_MS = 2 * 60_000;
const WAITING_MS = 15 * 60_000;
const OFFLINE_MS = 2 * 60 * 60_000;

export function deriveStatus(recordedAt: Date | string, hinted: PresenceStatus | null = null): PresenceStatus {
  const age = Date.now() - new Date(recordedAt).getTime();
  if (age > OFFLINE_MS) return "sleeping";
  if (age > WAITING_MS) return "offline";
  if (age > ONLINE_MS) return "waiting";
  if (hinted === "waiting" || hinted === "online") return hinted;
  return "online";
}

/** GPS ping rate limit: 12 / minute per user (in-memory, single API process). */
const hits = new Map<number, { count: number; resetAt: number }>();
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 12;

export function assertLocationRate(userId: number): void {
  const now = Date.now();
  const cur = hits.get(userId);
  if (!cur || cur.resetAt <= now) {
    hits.set(userId, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  if (cur.count >= MAX_PER_WINDOW) {
    throw new HttpError(429, "Juda ko'p so'rov — bir daqiqadan keyin qayta urinib ko'ring");
  }
  cur.count += 1;
}

export async function upsert(input: {
  user_id: number;
  lat: number;
  lng: number;
  accuracy_m?: number | null;
  battery_pct?: number | null;
  status?: PresenceStatus | null;
}) {
  const status = input.status ?? "online";
  const { rows } = await pool.query(
    `INSERT INTO agent_locations (user_id, lat, lng, accuracy_m, battery_pct, status, recorded_at)
     VALUES ($1,$2,$3,$4,$5,$6, now())
     ON CONFLICT (user_id) DO UPDATE SET
       lat = EXCLUDED.lat, lng = EXCLUDED.lng,
       accuracy_m = EXCLUDED.accuracy_m, battery_pct = EXCLUDED.battery_pct,
       status = EXCLUDED.status, recorded_at = now()
     RETURNING *`,
    [input.user_id, input.lat, input.lng, input.accuracy_m ?? null, input.battery_pct ?? null, status],
  );
  const row = rows[0];
  return { ...row, status: deriveStatus(row.recorded_at, row.status) };
}

export async function list(statusFilter?: PresenceStatus) {
  const { rows } = await pool.query(
    `SELECT l.*, u.full_name, u.role, u.phone, u.region, t.name AS territory_name
     FROM agent_locations l
     JOIN users u ON u.id = l.user_id
     LEFT JOIN territories t ON t.id = u.territory_id
     WHERE u.active AND u.role IN ('agent', 'courier')
     ORDER BY l.recorded_at DESC`,
  );
  const items = rows.map((r) => {
    const status = deriveStatus(r.recorded_at, r.status);
    return { ...r, status };
  });
  if (!statusFilter) return items;
  return items.filter((r) => r.status === statusFilter);
}
