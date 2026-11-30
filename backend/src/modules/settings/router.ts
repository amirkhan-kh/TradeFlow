import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { notFound, parse } from "../../core/http.js";
import * as repo from "./repository.js";

const INN = /^(\d{9}|\d{14})$/;

const companySchema = z.object({
  legal_name: z.string().trim().min(2).max(200),
  brand_name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(40).optional().or(z.literal("").transform(() => undefined)),
  email: z.email("Email noto'g'ri").optional().or(z.literal("").transform(() => undefined)),
  address: z.string().trim().max(500).optional().or(z.literal("").transform(() => undefined)),
  region_text: z.string().trim().max(120).optional().or(z.literal("").transform(() => undefined)),
  director: z.string().trim().max(120).optional().or(z.literal("").transform(() => undefined)),
  bank_details: z.string().trim().max(2000).optional().or(z.literal("").transform(() => undefined)),
  inn: z
    .string()
    .trim()
    .regex(INN, "INN 9 yoki 14 ta raqam")
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

export const settingsRouter = Router();

settingsRouter.get("/company", allow(), async (_req, res) => {
  const item = await repo.getCompany();
  if (!item) throw notFound("Kompaniya profili topilmadi");
  res.json(item);
});

settingsRouter.patch("/company", allow(), async (req, res) => {
  const item = await repo.updateCompany(parse(companySchema, req.body));
  if (!item) throw notFound("Kompaniya profili topilmadi");
  res.json(item);
});
