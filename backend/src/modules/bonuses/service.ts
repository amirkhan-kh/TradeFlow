import { conflict, HttpError, notFound } from "../../core/http.js";
import * as repo from "./repository.js";

export interface BonusBody {
  name: string;
  kind: "product" | "discount";
  product_id: number;
  min_qty: number;
  bonus_product_id?: number | null;
  bonus_qty?: number | null;
  discount_pct?: number | null;
  active: boolean;
}

function normalize(input: BonusBody): repo.BonusInput {
  if (input.kind === "product") {
    if (!input.bonus_product_id || !input.bonus_qty) throw new HttpError(422, "Tovar bonusi uchun bonus tovar va miqdor kerak");
    if (input.discount_pct != null) throw new HttpError(422, "Tovar bonusida chegirma bo'lmaydi");
    return {
      name: input.name,
      kind: "product",
      product_id: input.product_id,
      min_qty: input.min_qty,
      bonus_product_id: input.bonus_product_id,
      bonus_qty: input.bonus_qty,
      discount_pct: null,
      active: input.active,
    };
  }
  if (input.discount_pct == null) throw new HttpError(422, "Chegirma bonusi uchun foiz kerak");
  if (input.bonus_product_id != null || input.bonus_qty != null) throw new HttpError(422, "Chegirma bonusida bonus tovar bo'lmaydi");
  return {
    name: input.name,
    kind: "discount",
    product_id: input.product_id,
    min_qty: input.min_qty,
    bonus_product_id: null,
    bonus_qty: null,
    discount_pct: input.discount_pct,
    active: input.active,
  };
}

async function assertProducts(input: repo.BonusInput) {
  if (!(await repo.activeProduct(input.product_id))) throw notFound(`Tovar #${input.product_id} topilmadi yoki faol emas`);
  if (input.bonus_product_id != null && !(await repo.activeProduct(input.bonus_product_id))) {
    throw notFound(`Tovar #${input.bonus_product_id} topilmadi yoki faol emas`);
  }
}

function mapWriteError(err: unknown): never {
  const code = (err as { code?: string }).code;
  if (code === "23505") throw conflict("Bunday bonus allaqachon mavjud");
  if (code === "23514" || code === "23503") throw new HttpError(422, "Bonus qoidasi noto'g'ri");
  throw err;
}

export async function create(input: BonusBody) {
  const row = normalize(input);
  await assertProducts(row);
  try {
    return await repo.insert(row);
  } catch (err) {
    mapWriteError(err);
  }
}

export async function update(id: number, input: BonusBody) {
  if (!(await repo.get(id))) throw notFound("Bonus topilmadi");
  const row = normalize(input);
  await assertProducts(row);
  try {
    const saved = await repo.update(id, row);
    if (!saved) throw notFound("Bonus topilmadi");
    return saved;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    mapWriteError(err);
  }
}
