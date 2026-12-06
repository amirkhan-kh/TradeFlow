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
import { Chips, PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

type CatalogType =
  | "product-categories"
  | "client-channels"
  | "refusal-reasons"
  | "return-reasons"
  | "photo-report-categories"
  | "units";

const TABS: { value: CatalogType; label: MsgKey }[] = [
  { value: "product-categories", label: "Mahsulot kategoriyalari" },
  { value: "client-channels", label: "Mijoz kanallari" },
  { value: "refusal-reasons", label: "Rad sabablari" },
  { value: "return-reasons", label: "Qaytarish sabablari" },
  { value: "photo-report-categories", label: "Foto hisobot turlari" },
  { value: "units", label: "O'lchov birliklari" },
];

const KIND_LABEL: Record<string, MsgKey> = {
  order: "Buyurtma",
  delivery: "Yetkazish",
  visit: "Tashrif",
};

interface Row {
  id: number;
  name: string;
  active: boolean;
  kind?: string;
  factor?: number;
}

export function CatalogsView() {
  const t = useT();
  const [tab, setTab] = useState<CatalogType>("product-categories");

  return (
    <div className="animate-rise">
      <PageHeader title={t("Kataloglar")} description={t("Kategoriya, kanal, o'lchov birligi, rad/qaytarish sabablari va foto turlari")} />
      <div className="mb-4">
        <Chips options={TABS.map((x) => ({ value: x.value, label: t(x.label) }))} value={tab} onChange={(v) => setTab(v as CatalogType)} />
      </div>
      <CatalogPanel key={tab} type={tab} />
    </div>
  );
}

function CatalogPanel({ type }: { type: CatalogType }) {
  const t = useT();
  const list = usePaged<Row>(`/catalogs/${type}`);
  const [editing, setEditing] = useState<Partial<Row> | null>(null);
  const hasKind = type === "refusal-reasons";
  const isUnit = type === "units";

  return (
    <>
      <div className="card">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Qidirish…")} />
          <Button onClick={() => setEditing({ active: true, kind: hasKind ? "order" : undefined })}>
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
            <Table head={[t("Nomi"), ...(hasKind ? [t("Tur")] : []), ...(isUnit ? [t("Nisbat")] : []), t("Holat"), ""]}>
              {list.data.items.map((row) => (
                <tr key={row.id}>
                  <td className="font-semibold text-ink-900">{row.name}</td>
                  {hasKind && <td className="text-ink-600">{row.kind ? t(KIND_LABEL[row.kind] ?? "Buyurtma") : "—"}</td>}
                  {isUnit && <td className="tabular-nums">{row.factor ?? 1}</td>}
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

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? t("Tahrirlash") : t("Yangi yozuv")}>
        {editing && (
          <CatalogForm
            type={type}
            hasKind={hasKind}
            isUnit={isUnit}
            initial={editing}
            onDone={() => {
              setEditing(null);
              list.reload();
            }}
          />
        )}
      </Modal>
    </>
  );
}

function CatalogForm({
  type,
  hasKind,
  isUnit,
  initial,
  onDone,
}: {
  type: CatalogType;
  hasKind: boolean;
  isUnit: boolean;
  initial: Partial<Row>;
  onDone: () => void;
}) {
  const t = useT();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState(initial.name ?? "");
  const donaLocked = name.trim() === "dona";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSaving(true);
    try {
      await api(initial.id ? `/catalogs/${type}/${initial.id}` : `/catalogs/${type}`, {
        method: initial.id ? "PATCH" : "POST",
        json: {
          name: f.name,
          active: f.active === "on",
          ...(hasKind ? { kind: f.kind } : {}),
          ...(isUnit ? { factor: donaLocked ? 1 : Number(f.factor) } : {}),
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
        <Input name="name" required value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      {isUnit && (
        <Field label={t("Nisbat")}>
          <Input name="factor" type="number" min={1} step={1} required defaultValue={donaLocked ? 1 : (initial.factor ?? 1)} disabled={donaLocked} />
        </Field>
      )}
      {hasKind && (
        <Field label={t("Tur")}>
          <Select name="kind" defaultValue={initial.kind ?? "order"}>
            <option value="order">{t("Buyurtma")}</option>
            <option value="delivery">{t("Yetkazish")}</option>
            <option value="visit">{t("Tashrif")}</option>
          </Select>
        </Field>
      )}
      <label className="flex items-center gap-2 text-sm font-medium text-ink-700">
        <input type="checkbox" name="active" defaultChecked={initial.active ?? true} className="size-4 accent-brand-600" /> {t("Faol")}
      </label>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" disabled={saving}>
        {t("Saqlash")}
      </Button>
    </form>
  );
}
