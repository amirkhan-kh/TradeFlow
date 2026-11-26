import { HttpError } from "../../core/http.js";

/** Per-user chat rate limit (in-memory; single API process). */
const hits = new Map<number, { count: number; resetAt: number }>();

const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 20;

export function assertChatRate(userId: number): void {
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
