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
    type: z.literal("restock_failed"),
    delivery_id: z.coerce.number().int().positive(),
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
  z.object({
    agent: z.literal("sales"),
    type: z.literal("plan_visit"),
    client_id: z.coerce.number().int().positive(),
    agent_id: z.coerce.number().int().positive(),
  }),
  z.object({
    agent: z.literal("finance"),
    type: z.literal("record_payment"),
    client_id: z.coerce.number().int().positive(),
    amount: z.coerce.number().positive().max(1_000_000_000),
    method: z.enum(["cash", "card", "transfer"]).default("cash"),
  }),
  z.object({
    agent: z.literal("stock"),
    type: z.literal("transfer_stock"),
    product_id: z.coerce.number().int().positive(),
    from_warehouse_id: z.coerce.number().int().positive(),
    to_warehouse_id: z.coerce.number().int().positive(),
    quantity: z.coerce.number().int().positive().max(100_000),
  }),
]);

insightsRouter.post("/actions", allow("manager", "auditor"), async (req, res) => {
  const input = parse(actionSchema, req.body);
  if (input.agent === "logistics" && req.user!.role !== "admin" && req.user!.role !== "manager") {
    throw new HttpError(403, "Ruxsat yo'q");
  }
  if ((input.type === "plan_visit" || input.type === "record_payment" || input.type === "transfer_stock") && req.user!.role !== "admin" && req.user!.role !== "manager") {
    throw new HttpError(403, "Ruxsat yo'q");
  }
  res.status(201).json(await applyAction(input, req.user!.id));
});
