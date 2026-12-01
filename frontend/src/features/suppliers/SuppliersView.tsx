"use client";

import { Factory, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { fmtMoney } from "@/shared/lib/format";
import { usePaged } from "@/shared/lib/usePaged";
import { Button } from "@/shared/ui/Button";
import { Field, Input, Textarea } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

interface Supplier {
  id: number;
  name: string;
  phone: string | null;
  inn: string | null;
  active: boolean;
  doc_count: number;
  balance: number;
}

export function SuppliersView() {
  const t = useT();
  const list = usePaged<Supplier>("/suppliers");
  const [open, setOpen] = useState(false);

  return (
    <div className="animate-rise">
      <PageHeader
        title={t("Yetkazuvchilar")}
        description={t("Kirim va qaytarish hujjatlari shu yetkazuvchiga bog'lanadi.")}
        actions={
          <>
            <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Nomi, telefon yoki INN…")} />
            <Button onClick={() => setOpen(true)}>
              <Plus className="size-4" /> {t("Yetkazuvchi qo'shish")}
            </Button>
          </>
        }
      />
      <div className="card">
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.items.length ? (
          <Empty title={t("Yetkazuvchi topilmadi")} />
        ) : (
          <>
            <Table head={[t("Nomi"), t("Telefon"), t("INN (STIR)"), t("Yetkazuvchiga qarz"), t("Hujjatlar"), t("Holat")]}>
              {list.data.items.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link href={`/dashboard/suppliers/${row.id}`} className="flex items-center gap-2 font-semibold text-brand-700 hover:underline">
                      <Factory className="size-4 text-brand-600" /> {row.name}
                    </Link>
                  </td>
                  <td className="text-ink-600">{row.phone ?? "—"}</td>
                  <td className="font-mono text-ink-600">{row.inn ?? "—"}</td>
                  <td className="font-semibold tabular-nums text-ink-900">{fmtMoney(row.balance)}</td>
                  <td className="tabular-nums text-ink-700">{row.doc_count}</td>
                  <td>
                    <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${row.active ? "bg-brand-100 text-brand-800" : "bg-ink-100 text-ink-500"}`}>
                      {row.active ? t("Faol") : t("Nofaol")}
                    </span>
                  </td>
                </tr>
              ))}
            </Table>
            <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
          </>
        )}
      </div>
      <SupplierForm open={open} onClose={() => setOpen(false)} />
    </div>
  );
}

function SupplierForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const [err, setErr] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setSaving(true);
    setErr(undefined);
    try {
      const row = await api<{ id: number }>("/suppliers", {
        method: "POST",
        json: {
          name: String(form.get("name") ?? "").trim(),
          phone: String(form.get("phone") ?? "").trim() || null,
          inn: String(form.get("inn") ?? "").trim() || null,
          address: String(form.get("address") ?? "").trim() || null,
          note: String(form.get("note") ?? "").trim() || null,
        },
      });
      onClose();
      router.push(`/dashboard/suppliers/${row.id}`);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={t("Yetkazuvchi qo'shish")}>
      <form onSubmit={submit} className="space-y-3">
        {err && <Alert>{err}</Alert>}
        <Field label={t("Nomi")}>
          <Input name="name" required minLength={2} maxLength={160} />
        </Field>
        <Field label={t("Telefon")}>
          <Input name="phone" maxLength={30} />
        </Field>
        <Field label={t("INN (STIR)")}>
          <Input name="inn" inputMode="numeric" maxLength={14} />
        </Field>
        <Field label={t("Manzil")}>
          <Input name="address" maxLength={300} />
        </Field>
        <Field label={t("Izoh")}>
          <Textarea name="note" rows={3} maxLength={500} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Bekor qilish")}
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "…" : t("Yaratish")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
