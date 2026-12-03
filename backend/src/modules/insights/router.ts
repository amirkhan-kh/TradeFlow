import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { langOf } from "../../core/i18n.js";
import { HttpError, parse } from "../../core/http.js";
import { applyAction } from "./actions.js";
import { run } from "./service.js";

export const insightsRouter = Router();

insightsRouter.get("/", async (req, res) => {
  res.json(await run(langOf(req)));
});

const actionSchema = z.discriminatedUnion("type", [
  z.object({
    agent: z.literal("audit"),
    type: z.literal("create_audit"),
    warehouse_id: z.coerce.number().int().positive(),
    auditor_id: z.coerce.number().int().positive().nullish(),
  }),
  z.object({
    agent: z.literal("logistics"),
    type: z.literal("assign_courier"),
    delivery_id: z.coerce.number().int().positive(),
    courier_id: z.coerce.number().int().positive().nullish(),
  }),
  z.object({
    agent: z.literal("logistics"),
    type: z.literal("draft_trip"),
    delivery_ids: z.array(z.coerce.number().int().positive()).min(1).max(12),
    courier_id: z.coerce.number().int().positive().nullish(),
    warehouse_id: z.coerce.number().int().positive().nullish(),
  }),
]);

insightsRouter.post("/actions", allow("manager", "auditor"), async (req, res) => {
  const input = parse(actionSchema, req.body);
  if (input.agent === "logistics" && req.user!.role !== "admin" && req.user!.role !== "manager") {
    throw new HttpError(403, "Ruxsat yo'q");
  }
  res.status(201).json(await applyAction(input, req.user!.id));
});
