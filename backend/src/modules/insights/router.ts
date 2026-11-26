import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { langOf } from "../../core/i18n.js";
import { parse } from "../../core/http.js";
import { applyAction, run } from "./service.js";

export const insightsRouter = Router();

insightsRouter.get("/", async (req, res) => {
  res.json(await run(langOf(req)));
});

const actionSchema = z.object({
  agent: z.literal("audit"),
  type: z.literal("create_audit"),
  warehouse_id: z.coerce.number().int().positive(),
  auditor_id: z.coerce.number().int().positive().nullish(),
});

insightsRouter.post("/actions", allow("manager", "auditor"), async (req, res) => {
  res.status(201).json(await applyAction(parse(actionSchema, req.body), req.user!.id));
});
