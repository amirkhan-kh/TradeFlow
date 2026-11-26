import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { langOf } from "../../core/i18n.js";
import { parse } from "../../core/http.js";
import { chat } from "./service.js";
import { AGENT_KEYS } from "./tools/types.js";

export const agentChatRouter = Router();

const bodySchema = z.object({
  /** `auto` = detect domain from the question and pick tools; UI follows returned `agent`. */
  agent: z.enum([...AGENT_KEYS, "auto"]),
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(4000),
      }),
    )
    .min(1)
    .max(24),
});

/** Q&A only. Write actions stay on /insights/actions. */
agentChatRouter.post("/chat", allow("manager", "auditor"), async (req, res) => {
  const body = parse(bodySchema, req.body);
  const result = await chat({
    agent: body.agent,
    messages: body.messages,
    userId: req.user!.id,
    lang: langOf(req),
  });
  res.json(result);
});
