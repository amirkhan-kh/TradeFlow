"use client";

import { Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { trData } from "@/shared/i18n/translate";
import { api } from "@/shared/lib/api";
import { useApi } from "@/shared/lib/useApi";
import { fmtMoney } from "@/shared/lib/format";
import { Button } from "@/shared/ui/Button";
import { Field, Input, Select, Textarea } from "@/shared/ui/Field";
import { SearchSelect, WarehouseSelect, type WarehouseOption } from "@/shared/ui/SearchSelect";
import { Alert } from "@/shared/ui/States";

interface Option {
  id: number;
  name: string;
}
interface ClientOption extends Option {
  region: string;
  balance: number;
  credit_limit: number;
  price_list_id: number | null;
  price_list_name: string | null;
}
interface ProductOption extends Option {
  sku: string;
  price: number;
  stock: number;
  reserved: number;
  unit: string;
}
interface ReasonOption extends Option {
  active: boolean;
}

export type OrderType = "sale" | "shelf_return" | "exchange";
type Line = { product: ProductOption | null; quantity: number; bonusPct?: number; unitName?: string };
type LineKind = "sale" | "return" | "replace";

const TYPES: { value: OrderType; label: MsgKey }[] = [
  { value: "sale", label: "Sotish" },
  { value: "shelf_return", label: "Javondan qaytarish" },
  { value: "exchange", label: "Almashtirish" },
];

const blank = (): Line => ({ product: null, quantity: 1 });

function lineSum(lines: Line[]) {
  return lines.reduce((sum, line) => sum + (line.product?.price ?? 0) * line.quantity, 0);
}

export function OrderForm({ initialType = "sale", onDone }: { initialType?: OrderType; onDone: () => void }) {
  const t = useT();
  const [type, setType] = useState<OrderType>(initialType);
  const [warehouse, setWarehouse] = useState<WarehouseOption | null>(null);
  const [client, setClient] = useState<ClientOption | null>(null);
  const [partner, setPartner] = useState<Option | null>(null);
  const [reason, setReason] = useState<ReasonOption | null>(null);
  const [lines, setLines] = useState<Line[]>([blank()]);
  const [replace, setReplace] = useState<Line[]>([blank()]);
  const [discount, setDiscount] = useState(0);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const saleLike = type === "exchange" ? replace : lines;
  const returned = type === "sale" ? 0 : lineSum(lines);
  const given = type === "exchange" ? lineSum(replace) : 0;
  const base = type === "exchange" ? given : lineSum(lines);
  const bonusPct =
    type === "sale" ? Math.min(Math.max(0, 100 - discount), lines.reduce((sum, line) => sum + (line.bonusPct ?? 0), 0)) : 0;
  const discounted = type === "shelf_return" ? base : base * (1 - (discount + bonusPct) / 100);
  const total = type === "shelf_return" ? -discounted : type === "exchange" ? discounted - returned : discounted;
  const overLimit = Boolean(client && client.credit_limit > 0 && total > 0 && client.balance + total > client.credit_limit);

  function changeType(next: OrderType) {
    setType(next);
    setReason(null);
    setDiscount(0);
    setLines([blank()]);
    setReplace([blank()]);
  }

  async function chooseClient(next: ClientOption | null) {
    setClient(next);
    const ids = [...lines, ...replace].flatMap((line) => (line.product ? [line.product.id] : []));
    if (!ids.length) return;
    const query = new URLSearchParams({ product_ids: ids.join(",") });
    if (next?.price_list_id) query.set("list_id", String(next.price_list_id));
    try {
      const quote = await api<{ items: { product_id: number; price: number }[] }>(`/price-lists/quote?${query}`);
      const map = new Map(quote.items.map((item) => [item.product_id, item.price]));
      const patch = (rows: Line[]) =>
        rows.map((line) =>
          line.product && map.has(line.product.id) ? { ...line, product: { ...line.product, price: map.get(line.product.id)! } } : line,
        );
      setLines(patch);
      setReplace(patch);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const kind: LineKind = type === "sale" ? "sale" : "return";
    const items =
      type === "exchange"
        ? [
            ...lines.filter((line) => line.product).map((line) => ({ product_id: line.product!.id, quantity: line.quantity, line_kind: "return" as const, unit_name: line.unitName || line.product!.unit })),
            ...replace.filter((line) => line.product).map((line) => ({ product_id: line.product!.id, quantity: line.quantity, line_kind: "replace" as const, unit_name: line.unitName || line.product!.unit })),
          ]
        : lines.filter((line) => line.product).map((line) => ({ product_id: line.product!.id, quantity: line.quantity, line_kind: kind, unit_name: line.unitName || line.product!.unit }));
    setSaving(true);
    setError(undefined);
    try {
      await api("/orders", {
        method: "POST",
        json: {
          type,
          client_id: client?.id,
          warehouse_id: f.get("warehouse_id"),
          partner_id: partner?.id ?? null,
          return_reason_id: type === "sale" ? undefined : reason?.id,
          discount_pct: type === "shelf_return" ? 0 : discount,
          note: f.get("note") || undefined,
          items,
        },
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Tur")}>
          <Select value={type} onChange={(e) => changeType(e.target.value as OrderType)} aria-label={t("Tur")}>
            {TYPES.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.label)}
              </option>
            ))}
          </Select>
        </Field>
        {type !== "sale" && (
          <Field label={t("Qaytarish sababi")}>
            <SearchSelect<ReasonOption>
              path="/catalogs/return-reasons"
              params={{ active: "true" }}
              required
              aria-label={t("Qaytarish sababi")}
              placeholder={t("Qaytarish sababini qidiring…")}
              value={reason}
              onChange={setReason}
              display={(item) => item.name}
            />
          </Field>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Mijoz (savdo nuqtasi)")}>
          <SearchSelect<ClientOption>
            path="/clients"
            required
            value={client}
            onChange={chooseClient}
            display={(c) => `${c.name} — ${c.region}`}
            hint={(c) => t("Qarz {debt} · limit {limit}", { debt: fmtMoney(c.balance), limit: c.credit_limit ? fmtMoney(c.credit_limit) : t("cheksiz") })}
          />
        </Field>
        <Field label={t("Ombor")}>
          <WarehouseSelect params={{ active: "true" }} name="warehouse_id" required value={warehouse} onChange={setWarehouse} />
        </Field>
        <Field label={t("Hamkor")}>
          <SearchSelect<Option>
            path="/partners"
            params={{ active: "true" }}
            aria-label={t("Hamkor")}
            placeholder={t("Hamkor tanlang")}
            value={partner}
            onChange={setPartner}
            display={(item) => item.name}
          />
        </Field>
      </div>

      <LineEditor
        label={type === "sale" ? t("Tovarlar") : t("Qaytariladigan tovarlar")}
        lines={type === "exchange" ? lines : saleLike}
        setLines={setLines}
        listId={client?.price_list_id}
        showBonus={type === "sale"}
      />
      {type === "exchange" && <LineEditor label={t("Beriladigan tovarlar")} lines={replace} setLines={setReplace} listId={client?.price_list_id} />}

      <div className="grid gap-4 sm:grid-cols-2">
        {type !== "shelf_return" && (
          <Field label={t("Chegirma, %")}>
            <Input type="number" min={0} max={50} step="0.5" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} />
          </Field>
        )}
        <Field label={t("Izoh")}>
          <Textarea name="note" className="min-h-10" rows={1} />
        </Field>
      </div>

      <div className="rounded-2xl bg-brand-50 p-4 text-sm">
        {type !== "sale" && (
          <div className="flex justify-between text-ink-600">
            <span>{t("Qaytarish summasi")}</span>
            <span className="tabular-nums">{fmtMoney(returned)}</span>
          </div>
        )}
        {type === "exchange" && (
          <div className="mt-1 flex justify-between text-ink-600">
            <span>{t("Berish summasi")}</span>
            <span className="tabular-nums">{fmtMoney(given)}</span>
          </div>
        )}
        {type === "sale" && (
          <div className="flex justify-between text-ink-600">
            <span>{t("Oraliq summa")}</span>
            <span className="tabular-nums">{fmtMoney(base)}</span>
          </div>
        )}
        {bonusPct > 0 && (
          <div className="mt-1 flex justify-between text-brand-700">
            <span>{t("Bonus chegirma {n}%", { n: bonusPct })}</span>
          </div>
        )}
        <div className="mt-1 flex justify-between text-base font-bold text-ink-900">
          <span>{t("Jami")}</span>
          <span className="tabular-nums">{fmtMoney(total)}</span>
        </div>
        {client?.price_list_name && <p className="mt-2 text-xs text-ink-500">{t("Narx turi: {name}", { name: client.price_list_name })}</p>}
        {client && type !== "shelf_return" && (
          <p className={`mt-2 text-xs ${overLimit ? "font-semibold text-red-600" : "text-ink-500"}`}>
            {t("Mijoz qarzi: {debt} / limit {limit}", { debt: fmtMoney(client.balance), limit: client.credit_limit ? fmtMoney(client.credit_limit) : t("cheksiz") })}
            {overLimit && ` — ${t("kredit limiti oshadi!")}`}
          </p>
        )}
      </div>

      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end gap-2">
        <Button type="submit" disabled={saving}>
          {saving ? t("Saqlanmoqda…") : t("Buyurtma yaratish")}
        </Button>
      </div>
    </form>
  );
}

function LineEditor({
  label,
  lines,
  setLines,
  listId,
  showBonus = false,
}: {
  label: string;
  lines: Line[];
  setLines: (next: Line[] | ((prev: Line[]) => Line[])) => void;
  listId?: number | null;
  showBonus?: boolean;
}) {
  const t = useT();
  const units = useApi<{ items: { id: number; name: string; factor: number }[] }>("/catalogs/units?active=true&limit=200");
  const update = (i: number, patch: Partial<Line>) => setLines((current) => current.map((line, j) => (j === i ? { ...line, ...patch } : line)));

  return (
    <div>
      <p className="label">{label}</p>
      <div className="space-y-2">
        {lines.map((line, i) => {
          const product = line.product;
          return (
            <div key={i} className="space-y-1">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <SearchSelect<ProductOption>
                    path="/products"
                    params={{ active: "true", price_list_id: listId ? String(listId) : undefined }}
                    required
                    aria-label={t("Tovar")}
                    placeholder={t("Tovar qidiring…")}
                    value={product}
                    onChange={(next) => update(i, { product: next, bonusPct: 0, unitName: next?.unit })}
                    display={(item) => item.name}
                    hint={(item) => `${item.sku} · ${fmtMoney(item.price)} · ${t("bo'sh {n}", { n: `${item.stock - item.reserved} ${trData(item.unit)}` })}`}
                  />
                </div>
                <Input
                  type="number"
                  min={1}
                  required
                  className="sm:w-24"
                  value={line.quantity}
                  onChange={(e) => update(i, { quantity: Number(e.target.value) })}
                  aria-label={t("Miqdor")}
                />
                <Select
                  className="sm:w-36"
                  aria-label={t("O'lchov birliklari")}
                  value={line.unitName || product?.unit || "dona"}
                  onChange={(e) => update(i, { unitName: e.target.value })}
                >
                  {(units.data?.items ?? []).map((unit) => (
                    <option key={unit.id} value={unit.name}>
                      {trData(unit.name)}
                    </option>
                  ))}
                  {product && !(units.data?.items ?? []).some((unit) => unit.name === (line.unitName || product.unit)) && (
                    <option value={line.unitName || product.unit}>{trData(line.unitName || product.unit)}</option>
                  )}
                </Select>
                <button
                  type="button"
                  onClick={() => setLines((current) => (current.length > 1 ? current.filter((_, j) => j !== i) : current))}
                  className="grid size-11 place-items-center rounded-xl text-ink-400 hover:bg-red-50 hover:text-red-600"
                  aria-label={t("Qatorni o'chirish")}
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              {product && line.quantity > 0 && <UnitHint units={units.data?.items ?? []} name={line.unitName || product.unit} qty={line.quantity} />}
              {showBonus && product && line.quantity > 0 && (
                <BonusHint productId={product.id} qty={line.quantity} onPct={(pct) => update(i, { bonusPct: pct })} />
              )}
            </div>
          );
        })}
      </div>
      <Button variant="ghost" size="sm" className="mt-2" onClick={() => setLines((current) => [...current, blank()])}>
        <Plus className="size-4" /> {t("Qator qo'shish")}
      </Button>
    </div>
  );
}

function UnitHint({ units, name, qty }: { units: { name: string; factor: number }[]; name: string; qty: number }) {
  const t = useT();
  const factor = Number(units.find((unit) => unit.name === name)?.factor ?? 1);
  if (!(factor > 1) || !qty) return null;
  return <p className="text-xs text-ink-500">{t("{n} {unit} · {base} dona", { n: qty, unit: trData(name), base: qty * factor })}</p>;
}

function BonusHint({ productId, qty, onPct }: { productId: number; qty: number; onPct: (pct: number) => void }) {
  const t = useT();
  const onPctRef = useRef(onPct);
  onPctRef.current = onPct;
  const [text, setText] = useState<string>();

  useEffect(() => {
    let live = true;
    api<{ items: { kind: string; min_qty: number; product_name: string; bonus_qty: number | null; discount_pct: number | null }[] }>(
      `/bonuses/match?product_id=${productId}&qty=${qty}`,
    )
      .then((res) => {
        if (!live) return;
        const rule = res.items[0];
        if (!rule) {
          setText(undefined);
          onPctRef.current(0);
          return;
        }
        if (rule.kind === "product") {
          setText(t("{min} ta {name}, {bonus} ta bonus", { min: rule.min_qty, name: rule.product_name, bonus: rule.bonus_qty ?? 0 }));
          onPctRef.current(0);
          return;
        }
        const pct = Number(rule.discount_pct ?? 0);
        setText(t("Bonus chegirma {n}%", { n: pct }));
        onPctRef.current(pct);
      })
      .catch(() => {
        if (!live) return;
        setText(undefined);
        onPctRef.current(0);
      });
    return () => {
      live = false;
    };
  }, [productId, qty, t]);

  if (!text) return null;
  return <p className="text-xs text-brand-700">{text}</p>;
}
