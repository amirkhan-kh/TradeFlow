"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { currency, dayLabel } from "@/shared/lib/format";
import { usePaged } from "@/shared/lib/usePaged";
import { Button } from "@/shared/ui/Button";
import { Field, Input, Select, Textarea } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { SearchSelect } from "@/shared/ui/SearchSelect";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

interface Holder {
  user_id: number;
  full_name: string;
  role: string;
  balance: number;
}

interface Entry {
  id: number;
  kind: "in" | "out";
  amount: number;
  note: string | null;
  occurred_on: string;
}

interface Person {
  id: number;
  full_name: string;
  role: string;
}

const money = (n: number) => `${new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n)} ${currency()}`;

function today() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function EmployeeBalance() {
  const t = useT();
  const list = usePaged<Holder>("/employee-balances");
  const [creating, setCreating] = useState(false);
  const [holder, setHolder] = useState<Holder | null>(null);

  return (
    <div>
      <PageHeader title={t("Xodim balansi")} description={t("Xodim qo'lidagi pul. Mijoz qarzi va omborga yozilmaydi.")} />
      <div className="card">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Qidirish…")} />
          <Button onClick={() => setCreating(true)}>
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
            <Table head={[t("Xodim"), t("Balans"), ""]}>
              {list.data.items.map((row) => (
                <tr key={row.user_id}>
                  <td className="font-semibold text-ink-900">{row.full_name}</td>
                  <td className="text-ink-700">{money(row.balance)}</td>
                  <td className="text-right">
                    <button type="button" onClick={() => setHolder(row)} className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50">
                      {t("Yozuvlar")}
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
            <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
          </>
        )}
      </div>
      <Modal open={creating} onClose={() => setCreating(false)} title={t("Balans yozuvi")}>
        {creating && (
          <EntryForm
            onDone={() => {
              setCreating(false);
              list.reload();
            }}
          />
        )}
      </Modal>
      <Modal open={holder !== null} onClose={() => setHolder(null)} title={holder?.full_name ?? t("Yozuvlar")}>
        {holder && <Ledger userId={holder.user_id} />}
      </Modal>
    </div>
  );
}

function Ledger({ userId }: { userId: number }) {
  const t = useT();
  const list = usePaged<Entry, { balance: number }>("/employee-balances/ledger", "", { user_id: String(userId) });
  return list.error ? (
    <ErrorState message={list.error} onRetry={list.reload} />
  ) : list.loading && !list.data ? (
    <Loading />
  ) : (
    <div className="grid gap-3">
      <p className="text-sm font-semibold text-ink-900">
        {t("Balans")}: {money(list.data?.balance ?? 0)}
      </p>
      {!list.data?.items.length ? (
        <Empty title={t("Yozuv topilmadi")} />
      ) : (
        <Table head={[t("Sana"), t("Tur"), t("Summa")]}>
          {list.data.items.map((row) => (
            <tr key={row.id}>
              <td className="text-ink-700">{dayLabel(row.occurred_on)}</td>
              <td className="text-ink-700">{row.kind === "in" ? t("Pul berish") : t("Pul qabul qilish")}</td>
              <td className="font-semibold text-ink-900">{money(row.amount)}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function EntryForm({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [person, setPerson] = useState<Person | null>(null);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!person) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSaving(true);
    setError(undefined);
    try {
      await api("/employee-balances", {
        method: "POST",
        json: { user_id: person.id, kind: f.kind, amount: Number(f.amount), note: f.note, occurred_on: f.occurred_on },
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <Field label={t("Xodim")}>
        <SearchSelect path="/users" value={person} onChange={setPerson} display={(item) => item.full_name} hint={(item) => item.role} required aria-label={t("Xodim")} />
      </Field>
      <Field label={t("Tur")}>
        <Select name="kind" defaultValue="in">
          <option value="in">{t("Pul berish")}</option>
          <option value="out">{t("Pul qabul qilish")}</option>
        </Select>
      </Field>
      <Field label={t("Summa")}>
        <Input name="amount" type="number" required min={0.01} step={0.01} />
      </Field>
      <Field label={t("Sana")}>
        <Input name="occurred_on" type="date" required defaultValue={today()} />
      </Field>
      <Field label={t("Izoh")}>
        <Textarea name="note" maxLength={300} />
      </Field>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" disabled={saving}>
        {t("Saqlash")}
      </Button>
    </form>
  );
}
