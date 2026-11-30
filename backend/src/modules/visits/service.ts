import type { Role } from "../../core/auth.js";
import { tx } from "../../core/db.js";
import { conflict, HttpError, notFound } from "../../core/http.js";
import { assertAssignee } from "../users/service.js";
import * as repo from "./repository.js";

interface Actor {
  id: number;
  role: Role;
}

function canManage(actor: Actor, agentId: number) {
  if (actor.role === "admin" || actor.role === "manager") return true;
  if (actor.role === "agent" && actor.id === agentId) return true;
  return false;
}

export function plan(input: { agent_id: number; planned_at: string; client_ids: number[] }, actor: Actor) {
  return tx(async (db) => {
    if (!canManage(actor, input.agent_id)) throw new HttpError(403, "Ruxsat yo'q");
    await assertAssignee(input.agent_id, ["agent"], db);
    for (const clientId of input.client_ids) {
      const { rows } = await db.query(`SELECT id FROM clients WHERE id=$1`, [clientId]);
      if (!rows[0]) throw new HttpError(422, "Mijoz topilmadi");
    }
    const created = await repo.insertMany(
      db,
      input.client_ids.map((client_id) => ({
        agent_id: input.agent_id,
        client_id,
        planned_at: input.planned_at,
      })),
    );
    return { created: created.length, items: created };
  });
}

export function apply(
  id: number,
  input: {
    action: "checkin" | "complete" | "skip" | "fail";
    outcome?: string;
    refusal_reason_id?: number | null;
    lat?: number | null;
    lng?: number | null;
  },
  actor: Actor,
) {
  return tx(async (db) => {
    const visit = await repo.lock(db, id);
    if (!visit) throw notFound("Tashrif topilmadi");
    if (!canManage(actor, visit.agent_id)) throw new HttpError(403, "Ruxsat yo'q");
    if (visit.status !== "planned") throw conflict("Tashrif allaqachon yakunlangan");

    if (input.action === "checkin") {
      if ((input.lat == null) !== (input.lng == null)) {
        throw new HttpError(422, "Kenglik va uzunlik juft bo'lishi kerak");
      }
      await repo.patch(db, id, {
        checkin_at: new Date(),
        lat: input.lat ?? null,
        lng: input.lng ?? null,
      });
      return repo.get(id, db);
    }

    if (input.action === "complete") {
      await repo.patch(db, id, {
        status: "done",
        outcome: input.outcome ?? null,
        checkin_at: visit.checkin_at ?? new Date(),
        lat: input.lat ?? null,
        lng: input.lng ?? null,
      });
      return repo.get(id, db);
    }

    if (input.action === "skip") {
      await repo.patch(db, id, {
        status: "skipped",
        outcome: input.outcome ?? null,
        refusal_reason_id: input.refusal_reason_id ?? null,
      });
      return repo.get(id, db);
    }

    // fail
    if (input.refusal_reason_id != null) {
      const { rows } = await db.query(
        `SELECT id FROM refusal_reasons WHERE id=$1 AND active AND kind='visit'`,
        [input.refusal_reason_id],
      );
      if (!rows[0]) throw new HttpError(422, "Rad sababi topilmadi");
    }
    await repo.patch(db, id, {
      status: "failed",
      outcome: input.outcome ?? null,
      refusal_reason_id: input.refusal_reason_id ?? null,
    });
    return repo.get(id, db);
  });
}
