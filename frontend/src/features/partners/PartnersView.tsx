"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { usePaged } from "@/shared/lib/usePaged";
import { Button } from "@/shared/ui/Button";
import { Field, Input } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

interface Partner {
  id: number;
  name: string;
  legal_name: string | null;
  inn: string | null;
  phone: string | null;
  address: string | null;
  active: boolean;
}

export function PartnersView() {
  const t = useT();
  const list = usePaged<Partner>("/partners");
  const [editing, setEditing] = useState<Partner | "new" | null>(null);

  return (
    <div className="animate-rise">
      <PageHeader title={t("Hamkorlar")} description={t("Hamkor kompaniyalar. Yetkazuvchi qarziga yozilmaydi.")} />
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
            <Table head={[t("Nomi"), t("INN (STIR)"), t("Telefon"), t("Holat"), ""]}>
              {list.data.items.map((row) => (
                <tr key={row.id}>
                  <td className="font-semibold text-ink-900">{row.name}</td>
                  <td className="text-ink-700">{row.inn ?? "—"}</td>
                  <td className="text-ink-700">{row.phone ?? "—"}</td>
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
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing && editing !== "new" ? t("Tahrirlash") : t("Yangi hamkor")}>
        {editing && (
          <PartnerForm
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

function PartnerForm({ initial, onDone }: { initial: Partner | null; onDone: () => void }) {
  const t = useT();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSaving(true);
    setError(undefined);
    try {
      await api(initial ? `/partners/${initial.id}` : "/partners", {
        method: initial ? "PATCH" : "POST",
        json: {
          name: f.name,
          legal_name: f.legal_name,
          inn: f.inn,
          phone: f.phone,
          address: f.address,
          active: f.active === "on",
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
        <Input name="name" required minLength={2} maxLength={160} defaultValue={initial?.name} />
      </Field>
      <Field label={t("Yuridik nomi")}>
        <Input name="legal_name" maxLength={200} defaultValue={initial?.legal_name ?? ""} />
      </Field>
      <Field label={t("INN (STIR)")}>
        <Input name="inn" inputMode="numeric" maxLength={14} defaultValue={initial?.inn ?? ""} />
      </Field>
      <Field label={t("Telefon")}>
        <Input name="phone" maxLength={30} defaultValue={initial?.phone ?? ""} />
      </Field>
      <Field label={t("Manzil")}>
        <Input name="address" maxLength={300} defaultValue={initial?.address ?? ""} />
      </Field>
      <label className="flex items-center gap-2 text-sm font-medium text-ink-700">
        <input type="checkbox" name="active" defaultChecked={initial?.active ?? true} className="size-4 accent-brand-600" /> {t("Faol")}
      </label>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" disabled={saving}>
        {t("Saqlash")}
      </Button>
    </form>
  );
}
