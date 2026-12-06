import type { Role } from "../../core/auth.js";
import { tx } from "../../core/db.js";
import { HttpError, notFound, type PageQuery } from "../../core/http.js";
import { findById } from "../users/repository.js";
import { assertAssignee } from "../users/service.js";
import * as repo from "./repository.js";
import type { EntryInput } from "./repository.js";

const TEAM: Role[] = ["agent", "courier", "manager"];

export function record(input: EntryInput, actorId: number) {
  return tx(async (db) => {
    await db.query(`SELECT id FROM users WHERE id=$1 FOR UPDATE`, [input.user_id]);
    await assertAssignee(input.user_id, TEAM, db);
    const row = await repo.insert(db, { ...input, created_by: actorId });
    if (!row) throw new HttpError(422, "Xodim balansida yetarli pul yo'q");
    return { ...row, balance: await repo.balance(input.user_id, db) };
  });
}

export async function ledger(userId: number, page: PageQuery) {
  if (!(await findById(userId))) throw notFound("Xodim topilmadi");
  const listed = await repo.list(userId, page);
  return { ...listed, balance: await repo.balance(userId) };
}
