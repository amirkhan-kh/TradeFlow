import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { conflict, idParam, notFound, pageOf, parse } from "../../core/http.js";
import * as repo from "./repository.js";

const INN = /^(\d{9}|\d{14})$/;

const schema = z.object({
  name: z.string().trim().min(2).max(160),
  legal_name: z.string().trim().max(200).nullish(),
  inn: z.string().trim().regex(INN, "INN 9 yoki 14 ta raqam").nullish().or(z.literal("").transform(() => null)),
  phone: z.string().trim().max(30).nullish(),
  address: z.string().trim().max(300).nullish(),
  active: z.boolean().default(true),
});

function blank(value: string | null | undefined) {
  const text = value?.trim() ?? "";
  return text ? text : null;
}

function inputOf(body: z.infer<typeof schema>): repo.PartnerInput {
  return {
    name: body.name,
    legal_name: blank(body.legal_name),
    inn: blank(body.inn),
    phone: blank(body.phone),
    address: blank(body.address),
    active: body.active,
  };
}

function writeError(err: unknown): never {
  const pg = err as { code?: string; constraint?: string };
  if (pg.code === "23505" && pg.constraint?.includes("inn")) throw conflict("Bunday INN allaqachon mavjud");
  if (pg.code === "23505") throw conflict("Bunday hamkor allaqachon mavjud");
  throw err;
}

export const partnersRouter = Router();

partnersRouter.get("/", async (req, res) => {
  const active = req.query.active === "true" ? true : req.query.active === "false" ? false : undefined;
  res.json(await repo.list({ ...pageOf(req), active }));
});

partnersRouter.get("/:id", async (req, res) => {
  const item = await repo.get(idParam(req));
  if (!item) throw notFound("Hamkor topilmadi");
  res.json(item);
});

partnersRouter.post("/", allow("manager"), async (req, res) => {
  try {
    res.status(201).json(await repo.insert(inputOf(parse(schema, req.body))));
  } catch (err) {
    writeError(err);
  }
});

partnersRouter.patch("/:id", allow("manager"), async (req, res) => {
  const id = idParam(req);
  if (!(await repo.get(id))) throw notFound("Hamkor topilmadi");
  try {
    const item = await repo.update(id, inputOf(parse(schema, req.body)));
    if (!item) throw notFound("Hamkor topilmadi");
    res.json(item);
  } catch (err) {
    writeError(err);
  }
});
