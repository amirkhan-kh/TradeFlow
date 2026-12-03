import { Router } from "express";
import { z } from "zod";
import { allow } from "../../core/auth.js";
import { pool } from "../../core/db.js";
import { HttpError, idParam, notFound, pageOf, parse } from "../../core/http.js";
import { clientPayload, emit } from "../integrations/events.js";
import { activeConfig } from "../integrations/service.js";
import { companyByTin } from "../integrations/providers/didox.js";
import { activeChannelName } from "../catalogs/repository.js";
import { activeName } from "../territories/repository.js";
import { assignable as assignablePriceList } from "../price-lists/repository.js";
import { assertAssignee } from "../users/service.js";
import * as repo from "./repository.js";

const INN = /^(\d{9}|\d{14})$/;

/** Empty / missing → null; otherwise finite number in range. Pair check after parse. */
const coord = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v === undefined || v === null ? null : v),
    z.coerce.number({ error: `${label} noto'g'ri` }).min(min, `${label} ${min}…${max}`).max(max, `${label} ${min}…${max}`).nullable(),
  );

const schema = z.object({
  name: z.string().trim().min(2),
  owner_name: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  region: z.string().trim().min(2).optional(),
  address: z.string().trim().optional(),
  inn: z.string().trim().regex(INN, "INN 9 yoki 14 ta raqam").optional().or(z.literal("").transform(() => undefined)),
  segment: z.enum(["A", "B", "C"]).default("B"),
  agent_id: z.coerce.number().int().positive().nullish(),
  credit_limit: z.coerce.number().min(0).default(0),
  territory_id: z.coerce.number().int().positive().nullish(),
  channel_id: z.coerce.number().int().positive().nullish(),
  lat: coord(-90, 90, "Kenglik"),
  lng: coord(-180, 180, "Uzunlik"),
  price_list_id: z.coerce.number().int().positive().nullish(),
});

/** A new assignment must be an active list. Keeping the client's current list is allowed after it is deactivated. */
async function priceListOf(id: number | null | undefined, previous?: number | null) {
  if (id == null) return null;
  if (previous != null && id === previous) return id;
  if (!(await assignablePriceList(id))) throw new HttpError(422, "Narx turi topilmadi yoki faol emas");
  return id;
}

async function withTerritory(input: z.infer<typeof schema>) {
  let region = input.region?.trim() || "";
  let territory_id = input.territory_id ?? null;
  if (territory_id != null) {
    const name = await activeName(territory_id);
    if (!name) throw new HttpError(422, "Hudud topilmadi yoki faol emas");
    if (!region) region = name;
  }
  if (region.length < 2) throw new HttpError(422, "Hudud yoki region majburiy");
  const channel_id = input.channel_id ?? null;
  if (channel_id != null) {
    const ch = await activeChannelName(channel_id);
    if (!ch) throw new HttpError(422, "Kanal topilmadi yoki faol emas");
  }
  const lat = input.lat ?? null;
  const lng = input.lng ?? null;
  if ((lat == null) !== (lng == null)) throw new HttpError(422, "Kenglik va uzunlik juft bo'lishi kerak");
  return { ...input, region, territory_id, channel_id, lat, lng };
}

export const clientsRouter = Router();

clientsRouter.get("/", async (req, res) => {
  const territory_id = req.query.territory_id ? Number(req.query.territory_id) : undefined;
  if (territory_id != null && (!Number.isInteger(territory_id) || territory_id < 1)) {
    throw new HttpError(422, "territory_id noto'g'ri");
  }
  res.json(await repo.list({ ...pageOf(req), territory_id }));
});

clientsRouter.get("/lookup/:inn", allow("manager", "agent"), async (req, res) => {
  const inn = String(req.params.inn);
  if (!INN.test(inn)) throw new HttpError(422, "INN 9 yoki 14 ta raqam");
  const config = await activeConfig("didox");
  if (!config) throw new HttpError(409, "Didox integratsiyasi ulanmagan");
  try {
    res.json(await companyByTin(config, inn));
  } catch (err) {
    throw new HttpError(502, `Soliq bazasidan olinmadi: ${(err as Error).message}`);
  }
});

clientsRouter.get("/:id", async (req, res) => {
  const id = idParam(req);
  const client = await repo.get(id);
  if (!client) throw notFound("Mijoz topilmadi");
  res.json({ ...client, ledger: await repo.ledger(id) });
});

clientsRouter.post("/", allow("manager", "agent"), async (req, res) => {
  const parsed = await withTerritory(parse(schema, req.body));
  const input = { ...parsed, price_list_id: await priceListOf(parsed.price_list_id) };
  await assertAssignee(input.agent_id, ["agent"]);
  const client = await repo.insert(input);
  await emit(pool, "client.created", () => clientPayload(pool, client.id));
  res.status(201).json(client);
});

clientsRouter.put("/:id", allow("manager"), async (req, res) => {
  const id = idParam(req);
  const parsed = await withTerritory(parse(schema, req.body));
  const before = await repo.get(id);
  if (!before) throw notFound("Mijoz topilmadi");
  const input = { ...parsed, price_list_id: await priceListOf(parsed.price_list_id, before.price_list_id) };
  if (input.agent_id && input.agent_id !== before.agent_id) await assertAssignee(input.agent_id, ["agent"]);
  const item = await repo.update(id, input);
  if (!item) throw notFound("Mijoz topilmadi");
  res.json(item);
});
