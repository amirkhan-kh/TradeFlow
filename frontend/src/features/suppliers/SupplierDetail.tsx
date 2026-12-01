"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { METHODS } from "@/features/finance/PaymentForm";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { fmtDate, fmtMoney } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { StatusBadge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Field, Input, Textarea } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { PageHeader, Table } from "@/shared/ui/Page";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";
import { SupplierPayForm } from "./SupplierPayForm";

interface Supplier {
  id: number;
  name: string;
  phone: string | null;
  inn: string | null;
  address: string | null;
  note: string | null;
  active: boolean;
  balance: number;
  ledger: { kind: "receipt" | "return" | "payment"; ref: string; debit: number; credit: number; at: string }[];
}

interface Doc {
  id: number;
  number: string;
  type: string;
  status: string;
  warehouse_name: string;
  created_at: string;
}

export function SupplierDetail({ id }: { id: number }) {
  const t = useT();
  const supplier = useApi<Supplier>(`/suppliers/${id}`);
  const docs = useApi<{ items: Doc[] }>(`/warehouse-docs?supplier_id=${id}&limit=20`);
  const [err, setErr] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [pay, setPay] = useState(false);

  if (supplier.error) return <ErrorState message={supplier.error} onRetry={supplier.reload} />;
  if (supplier.loading && !supplier.data) return <Loading />;
  if (!supplier.data) return null;
  const row = supplier.data;

  function typeLabel(type: string) {
    if (type === "receipt") return t("Kirim");
    if (type === "supplier_return") return t("Yetkazuvchiga qaytarish");
    if (type === "writeoff") return t("Chiqim");
    return t("Tuzatish");
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setSaving(true);
    setErr(undefined);
    try {
      await api(`/suppliers/${id}`, {
        method: "PATCH",
        json: {
          name: String(form.get("name") ?? "").trim(),
          phone: String(form.get("phone") ?? "").trim() || null,
          inn: String(form.get("inn") ?? "").trim() || null,
          address: String(form.get("address") ?? "").trim() || null,
          note: String(form.get("note") ?? "").trim() || null,
          active: form.get("active") === "on",
        },
      });
      supplier.reload();
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="animate-rise">
      <Link href="/dashboard/suppliers" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />
        {t("Yetkazuvchilar")}
      </Link>
      <PageHeader
        title={row.name}
        description={t("Kirim va qaytarish hujjatlari shu yetkazuvchiga bog'lanadi.")}
        actions={
          <Button onClick={() => setPay(true)}>
            {t("Yetkazuvchiga to'lov")}
          </Button>
        }
      />
      <section className="card mb-4 p-5">
        <p className="text-sm text-ink-500">{t("Yetkazuvchiga qarz")}</p>
        <p className="mt-1 text-2xl font-extrabold text-ink-900 tabular-nums">{fmtMoney(row.balance)}</p>
      </section>
      <form key={row.id} onSubmit={save} className="card mb-4 space-y-3 p-4">
        {err && <Alert>{err}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Nomi")}>
            <Input name="name" required minLength={2} maxLength={160} defaultValue={row.name} />
          </Field>
          <Field label={t("Telefon")}>
            <Input name="phone" maxLength={30} defaultValue={row.phone ?? ""} />
          </Field>
          <Field label={t("INN (STIR)")}>
            <Input name="inn" inputMode="numeric" maxLength={14} defaultValue={row.inn ?? ""} />
          </Field>
          <Field label={t("Manzil")}>
            <Input name="address" maxLength={300} defaultValue={row.address ?? ""} />
          </Field>
        </div>
        <Field label={t("Izoh")}>
          <Textarea name="note" rows={3} maxLength={500} defaultValue={row.note ?? ""} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-ink-700">
          <input type="checkbox" name="active" defaultChecked={row.active} className="size-4 accent-brand-600" />
          {t("Faol")}
        </label>
        <div className="flex justify-end">
          <Button type="submit" disabled={saving}>
            {saving ? "…" : t("Saqlash")}
          </Button>
        </div>
      </form>
      <section className="card mb-4">
        <h2 className="border-b border-ink-100 px-4 py-3 text-sm font-semibold text-ink-900">{t("Akt sverka (o'zaro hisob-kitob)")}</h2>
        {row.ledger.length === 0 ? (
          <Empty title={t("Operatsiyalar yo'q")} />
        ) : (
          <Table head={[t("Sana"), t("Operatsiya"), t("Hujjat"), t("Debet (kirim)"), t("Kredit (to'lov)")]}>
            {row.ledger.map((line, i) => (
              <tr key={`${line.kind}-${line.at}-${i}`}>
                <td className="whitespace-nowrap text-ink-500">{fmtDate(line.at, true)}</td>
                <td className="font-medium">
                  {line.kind === "receipt" ? t("Kirim") : line.kind === "return" ? t("Yetkazuvchiga qaytarish") : t("To'lov")}
                </td>
                <td className="text-ink-600">{line.kind === "payment" ? (METHODS[line.ref] ? t(METHODS[line.ref]) : line.ref) : line.ref}</td>
                <td className="font-semibold tabular-nums">{line.debit ? fmtMoney(line.debit) : ""}</td>
                <td className="font-semibold text-brand-700 tabular-nums">{line.credit ? fmtMoney(line.credit) : ""}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
      <div className="card">
        <h2 className="border-b border-ink-100 px-4 py-3 text-sm font-semibold text-ink-900">{t("Hujjatlar")}</h2>
        {docs.error ? (
          <ErrorState message={docs.error} onRetry={docs.reload} />
        ) : docs.loading && !docs.data ? (
          <Loading />
        ) : !docs.data?.items.length ? (
          <Empty title={t("Yetkazuvchi hujjatlari yo'q")} />
        ) : (
          <Table head={[t("Raqam"), t("Turi"), t("Ombor"), t("Holat"), t("Sana")]}>
            {docs.data.items.map((doc) => (
              <tr key={doc.id}>
                <td>
                  <Link href={`/dashboard/warehouse-docs/${doc.id}`} className="font-semibold text-brand-700 hover:underline">
                    {doc.number}
                  </Link>
                </td>
                <td className="text-ink-700">{typeLabel(doc.type)}</td>
                <td className="text-ink-700">{doc.warehouse_name}</td>
                <td>
                  <StatusBadge status={doc.status} />
                </td>
                <td className="whitespace-nowrap text-ink-500">{fmtDate(doc.created_at)}</td>
              </tr>
            ))}
          </Table>
        )}
      </div>
      <Modal
        open={pay}
        onClose={() => setPay(false)}
        title={t("Yetkazuvchiga to'lov")}
        description={t("{name} — qarz {sum}", { name: row.name, sum: fmtMoney(row.balance) })}
      >
        {pay && (
          <SupplierPayForm
            supplierId={row.id}
            onDone={() => {
              setPay(false);
              supplier.reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}
