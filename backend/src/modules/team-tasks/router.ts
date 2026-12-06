import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { HttpError, idParam, notFound, pageOf, parse } from "../../core/http.js";
import * as repo from "./repository.js";
import * as service from "./service.js";
import type { TaskStatus, TaskWrite } from "./repository.js";

const STATUSES = ["open", "done", "cancelled"] as const;

const schema = z.object({
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().max(1000).nullish().or(z.literal("")),
  assignee_id: z.coerce.number().int().positive(),
  client_id: z.union([z.coerce.number().int().positive(), z.literal(""), z.null()]).optional(),
  due_on: z.string().trim().max(10).nullish().or(z.literal("")),
});

const statusSchema = z.object({ status: z.enum(STATUSES) });

function inputOf(body: z.infer<typeof schema>): TaskWrite {
  return {
    title: body.title,
    body: body.body ?? null,
    assignee_id: body.assignee_id,
    client_id: typeof body.client_id === "number" ? body.client_id : null,
    due_on: body.due_on ?? null,
  };
}

function statusOf(raw?: string): TaskStatus | undefined {
  if (!raw) return undefined;
  if (!STATUSES.includes(raw as TaskStatus)) throw new HttpError(422, "Holat noto'g'ri");
  return raw as TaskStatus;
}

function mine(role: string, id: number) {
  return role === "agent" || role === "courier" ? id : undefined;
}

export const teamTasksRouter = Router();

teamTasksRouter.get("/", async (req, res) => {
  const page = pageOf(req);
  const assignee = z.coerce.number().int().positive().optional().parse(req.query.assignee_id);
  const only = mine(req.user!.role, req.user!.id);
  res.json(await repo.list({ ...page, status: statusOf(page.status), assignee_id: only ?? assignee }));
});

teamTasksRouter.get("/:id", async (req, res) => {
  const item = await repo.get(idParam(req));
  if (!item) throw notFound("Vazifa topilmadi");
  const only = mine(req.user!.role, req.user!.id);
  if (only && item.assignee_id !== only) throw notFound("Vazifa topilmadi");
  res.json(item);
});

teamTasksRouter.post("/", allow("manager"), async (req, res) => {
  res.status(201).json(await service.create(inputOf(parse(schema, req.body)), req.user!.id));
});

teamTasksRouter.patch("/:id/status", async (req, res) => {
  const { status } = parse(statusSchema, req.body);
  res.json(await service.setStatus(idParam(req), status, req.user!));
});

teamTasksRouter.patch("/:id", allow("manager"), async (req, res) => {
  res.json(await service.update(idParam(req), inputOf(parse(schema, req.body))));
});
