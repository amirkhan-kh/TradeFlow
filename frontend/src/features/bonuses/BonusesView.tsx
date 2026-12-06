"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { api } from "@/shared/lib/api";
import { usePaged } from "@/shared/lib/usePaged";
import { Button } from "@/shared/ui/Button";
import { Field, Input, Select } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { SearchSelect } from "@/shared/ui/SearchSelect";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

type Kind = "product" | "discount";

interface Bonus {
  id: number;
  name: string;
  kind: Kind;
  product_id: number;
  product_name: string;
  min_qty: number;
  bonus_product_id: number | null;
  bonus_product_name: string | null;
  bonus_qty: number | null;
  discount_pct: string | number | null;
  active: boolean;
}

interface ProductPick {
  id: number;
  name: string;
  sku: string;
}

const KIND: Record<Kind, MsgKey> = {
  product: "Tovar bonusi",
  discount: "Chegirma bonusi",
};

function condition(row: Bonus) {
  if (row.kind === "discount") return `${row.min_qty} → ${Number(row.discount_pct)}%`;
  return `${row.min_qty} → ${row.bonus_product_name ?? ""} × ${row.bonus_qty}`;
}

export function BonusesView() {
  const t = useT();
  const list = usePaged<Bonus>("/bonuses");
  const [editing, setEditing] = useState<Bonus | "new" | null>(null);

  return (
    <div className="animate-rise">
      <PageHeader title={t("Bonuslar")} description={t("Bonus qoidalari. Buyurtmaga hali yozilmaydi.")} />
      <div className="card">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Qidirish…")} />
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" /> {t("Qo'shish")}
          </Button>
        </div>
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.items.length ? (
          <Empty title={t("Yozuv topilmadi")} />
        ) : (
          <>
            <Table head={[t("Nomi"), t("Tur"), t("Tovar"), t("Shart"), t("Holat"), ""]}>
              {list.data.items.map((row) => (
                <tr key={row.id}>
                  <td className="font-semibold text-ink-900">{row.name}</td>
                  <td className="text-ink-600">{t(KIND[row.kind])}</td>
                  <td className="text-ink-700">{row.product_name}</td>
                  <td className="text-ink-700">{condition(row)}</td>
                  <td>
                    <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${row.active ? "bg-brand-100 text-brand-800" : "bg-ink-100 text-ink-500"}`}>
                      {row.active ? t("Faol") : t("Nofaol")}
                    </span>
                  </td>
                  <td>
                    <button type="button" onClick={() => setEditing(row)} className="rounded-lg p-2 text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label={t("Tahrirlash")}>
                      <Pencil className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
            <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
          </>
        )}
      </div>
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing && editing !== "new" ? t("Tahrirlash") : t("Yangi bonus")}>
        {editing && (
          <BonusForm
            initial={editing === "new" ? null : editing}
            onDone={() => {
              setEditing(null);
              list.reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function BonusForm({ initial, onDone }: { initial: Bonus | null; onDone: () => void }) {
  const t = useT();
  const [kind, setKind] = useState<Kind>(initial?.kind ?? "product");
  const [product, setProduct] = useState<ProductPick | null>(initial ? { id: initial.product_id, name: initial.product_name, sku: "" } : null);
  const [gift, setGift] = useState<ProductPick | null>(
    initial?.bonus_product_id ? { id: initial.bonus_product_id, name: initial.bonus_product_name ?? "", sku: "" } : null,
  );
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!product) return;
    if (kind === "product" && !gift) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSaving(true);
    setError(undefined);
    try {
      await api(initial ? `/bonuses/${initial.id}` : "/bonuses", {
        method: initial ? "PATCH" : "POST",
        json: {
          name: f.name,
          kind,
          product_id: product.id,
          min_qty: Number(f.min_qty),
          active: f.active === "on",
          ...(kind === "product"
            ? { bonus_product_id: gift!.id, bonus_qty: Number(f.bonus_qty) }
            : { discount_pct: Number(f.discount_pct) }),
        },
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <Field label={t("Nomi")}>
        <Input name="name" required minLength={2} maxLength={120} defaultValue={initial?.name} />
      </Field>
      <Field label={t("Tur")}>
        <Select name="kind" value={kind} onChange={(e) => setKind(e.target.value as Kind)}>
          <option value="product">{t("Tovar bonusi")}</option>
          <option value="discount">{t("Chegirma bonusi")}</option>
        </Select>
      </Field>
      <Field label={t("Tovar")}>
        <SearchSelect path="/products" params={{ active: "true" }} value={product} onChange={setProduct} display={(item) => item.name} hint={(item) => item.sku} placeholder={t("Tovar qidiring…")} aria-label={t("Tovar")} required />
      </Field>
      <Field label={t("Nechta olinsa")}>
        <Input name="min_qty" type="number" required min={1} max={100000} step={1} defaultValue={initial?.min_qty ?? 1} />
      </Field>
      {kind === "product" ? (
        <>
          <Field label={t("Bonus tovar")}>
            <SearchSelect path="/products" params={{ active: "true" }} value={gift} onChange={setGift} display={(item) => item.name} hint={(item) => item.sku} placeholder={t("Tovar qidiring…")} aria-label={t("Bonus tovar")} required />
          </Field>
          <Field label={t("Bonus miqdori")}>
            <Input name="bonus_qty" type="number" required min={1} max={100000} step={1} defaultValue={initial?.bonus_qty ?? 1} />
          </Field>
        </>
      ) : (
        <Field label={t("Chegirma foizi")}>
          <Input name="discount_pct" type="number" required min={0.01} max={50} step="0.01" defaultValue={initial?.discount_pct ?? ""} />
        </Field>
      )}
      <label className="flex items-center gap-2 text-sm font-medium text-ink-700">
        <input type="checkbox" name="active" defaultChecked={initial?.active ?? true} className="size-4 accent-brand-600" /> {t("Faol")}
      </label>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" disabled={saving || !product || (kind === "product" && !gift)}>
        {t("Saqlash")}
      </Button>
    </form>
  );
}
