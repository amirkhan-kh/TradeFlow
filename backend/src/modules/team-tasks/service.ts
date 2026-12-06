import type { Role } from "../../core/auth.js";
import { HttpError, conflict, notFound } from "../../core/http.js";
import * as clients from "../clients/repository.js";
import { assertAssignee } from "../users/service.js";
import * as repo from "./repository.js";
import type { TaskStatus, TaskWrite } from "./repository.js";

const TEAM: Role[] = ["agent", "courier", "manager"];

const NEXT: Record<TaskStatus, TaskStatus[]> = {
  open: ["done", "cancelled"],
  done: ["open", "cancelled"],
  cancelled: ["open"],
};

function blank(value: string | null | undefined) {
  const text = value?.trim() ?? "";
  return text ? text : null;
}

function due(value: string | null | undefined) {
  const text = value?.trim() ?? "";
  if (!text) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new HttpError(422, "Sana noto'g'ri");
  const [year, month, day] = text.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw new HttpError(422, "Sana noto'g'ri");
  }
  return text;
}

async function assignee(id: number) {
  await assertAssignee(id, TEAM);
}

async function client(id: number | null) {
  if (id == null) return;
  const row = await clients.get(id);
  if (!row) throw notFound("Mijoz topilmadi");
}

function write(input: TaskWrite): TaskWrite {
  return { ...input, body: blank(input.body), due_on: due(input.due_on) };
}

export async function create(input: TaskWrite, userId: number) {
  await assignee(input.assignee_id);
  await client(input.client_id);
  return repo.insert({ ...write(input), created_by: userId });
}

export async function update(id: number, input: TaskWrite) {
  if (!(await repo.get(id))) throw notFound("Vazifa topilmadi");
  await assignee(input.assignee_id);
  await client(input.client_id);
  const row = await repo.update(id, write(input));
  if (!row) throw notFound("Vazifa topilmadi");
  return row;
}

export async function setStatus(id: number, status: TaskStatus, user: { id: number; role: string }) {
  const row = await repo.get(id);
  if (!row) throw notFound("Vazifa topilmadi");
  const manager = user.role === "admin" || user.role === "manager";
  if (!manager) {
    const field = user.role === "agent" || user.role === "courier";
    if (!field || row.assignee_id !== user.id || (status !== "open" && status !== "done")) {
      throw new HttpError(403, "Ruxsat yo'q");
    }
  }
  if (row.status === status) throw conflict("Holat allaqachon shunday");
  if (!NEXT[row.status as TaskStatus].includes(status)) throw new HttpError(422, "Holat noto'g'ri");
  const next = await repo.setStatus(id, status);
  if (!next) throw notFound("Vazifa topilmadi");
  return next;
}
