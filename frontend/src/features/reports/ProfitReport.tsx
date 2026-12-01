"use client";

import { HandCoins, Plus, Trash2, TrendingUp, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { api } from "@/shared/lib/api";
import { fmtDate, fmtMoney } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { usePaged } from "@/shared/lib/usePaged";
import { Button } from "@/shared/ui/Button";
import { Field, Input, Select, Textarea } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { KpiCard, Pagination, Table } from "@/shared/ui/Page";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

const CATEGORIES = ["rent", "salary", "transport", "other"] as const;
const CATEGORY_LABEL: Record<(typeof CATEGORIES)[number], MsgKey> = {
  rent: "Ijara",
  salary: "Ish haqi",
  transport: "Yo'l xarajati",
  other: "Boshqa xarajat",
};

interface Expense {
  id: number;
  spent_on: string;
  category: string;
  amount: number;
  note: string | null;
  user_name: string | null;
}

interface Pnl {
  sales: number;
  cogs: number;
  expenses: number;
  profit: number;
  cash_in: number;
  cash_out: number;
  cash_net: number;
  cash: { at: string; kind: string; label: string; amount_in: number; amount_out: number }[];
}

function categoryLabel(t: (key: MsgKey) => string, category: string) {
  return category in CATEGORY_LABEL ? t(CATEGORY_LABEL[category as (typeof CATEGORIES)[number]]) : category;
}

function cashKind(t: (key: MsgKey) => string, kind: string) {
  if (kind === "payment") return t("Mijoz to'lovi");
  if (kind === "supplier_payment") return t("Yetkazuvchi to'lovi");
  return t("Xarajat");
}

export function ProfitReport({ from, to }: { from: string; to: string }) {
  const t = useT();
  const pnl = useApi<Pnl>(from && to ? `/expenses/pnl?from=${from}&to=${to}` : null);
  const list = usePaged<Expense>("/expenses", "", { from, to });
  const me = useApi<{ user: { role: string } }>("/auth/me");
  const canWrite = me.data?.user.role === "admin" || me.data?.user.role === "manager";
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    list.setPage(1);
  }, [from, to]);

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    setSaving(true);
    setError("");
    try {
      await api("/expenses", {
        method: "POST",
        json: { spent_on: form.spent_on, category: form.category, amount: form.amount, note: form.note || undefined },
      });
      setOpen(false);
      list.reload();
      pnl.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Xato"));
      setSaving(false);
    }
  }

  async function remove(id: number) {
    setError("");
    try {
      await api(`/expenses/${id}`, { method: "DELETE" });
      list.reload();
      pnl.reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Xato"));
    }
  }

  const report = pnl.data;

  return (
    <div className="flex flex-col gap-4 p-4">
      {canWrite && (
        <div className="flex justify-end">
          <Button onClick={() => setOpen(true)}>
            <Plus className="size-4" /> {t("Xarajat qo'shish")}
          </Button>
        </div>
      )}
      {error && <Alert>{error}</Alert>}
      {pnl.error ? (
        <ErrorState message={pnl.error} onRetry={pnl.reload} />
      ) : pnl.loading && !report ? (
        <Loading />
      ) : report ? (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <KpiCard label={t("Sotuv")} value={fmtMoney(report.sales)} icon={Wallet} />
            <KpiCard label={t("Tannarx")} value={fmtMoney(report.cogs)} icon={HandCoins} tone="navy" />
            <KpiCard label={t("Xarajat")} value={fmtMoney(report.expenses)} icon={HandCoins} tone="amber" />
            <KpiCard label={t("Foyda")} value={fmtMoney(report.profit)} icon={TrendingUp} tone={report.profit < 0 ? "red" : "brand"} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <KpiCard label={t("Kassa kirim")} value={fmtMoney(report.cash_in)} icon={Wallet} />
            <KpiCard label={t("Kassa chiqim")} value={fmtMoney(report.cash_out)} icon={Wallet} tone="amber" />
            <KpiCard label={t("Sof kassa")} value={fmtMoney(report.cash_net)} icon={TrendingUp} tone={report.cash_net < 0 ? "red" : "brand"} />
          </div>
          <section className="overflow-hidden rounded-xl border border-ink-100">
            <h2 className="border-b border-ink-100 px-4 py-3 text-sm font-semibold text-ink-900">{t("Kassa harakati")}</h2>
            {report.cash.length === 0 ? (
              <Empty title={t("Kassa harakati yo'q")} />
            ) : (
              <Table head={[t("Sana"), t("Turi"), t("Hujjat"), t("Kirim"), t("Chiqim")]}>
                {report.cash.map((row, i) => (
                  <tr key={`${row.kind}-${row.at}-${i}`}>
                    <td className="whitespace-nowrap text-ink-500">{fmtDate(row.at, true)}</td>
                    <td className="font-medium">{cashKind(t, row.kind)}</td>
                    <td className="text-ink-600">{row.kind === "expense" ? categoryLabel(t, row.label) : row.label}</td>
                    <td className="font-semibold text-brand-700 tabular-nums">{row.amount_in ? fmtMoney(row.amount_in) : ""}</td>
                    <td className="font-semibold tabular-nums">{row.amount_out ? fmtMoney(row.amount_out) : ""}</td>
                  </tr>
                ))}
              </Table>
            )}
          </section>
        </>
      ) : null}

      <section className="overflow-hidden rounded-xl border border-ink-100">
        <h2 className="border-b border-ink-100 px-4 py-3 text-sm font-semibold text-ink-900">{t("Xarajat")}</h2>
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.items.length ? (
          <Empty title={t("Xarajat yo'q")} />
        ) : (
          <>
            <Table head={[t("Sana"), t("Xarajat turi"), t("Summa"), t("Izoh"), ""]}>
              {list.data.items.map((row) => (
                <tr key={row.id}>
                  <td className="whitespace-nowrap text-ink-500">{fmtDate(row.spent_on)}</td>
                  <td className="font-medium">{categoryLabel(t, row.category)}</td>
                  <td className="font-semibold tabular-nums">{fmtMoney(row.amount)}</td>
                  <td className="text-ink-600">{row.note ?? "—"}</td>
                  <td className="text-right">
                    {canWrite && (
                      <button
                        type="button"
                        className="rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-600"
                        aria-label={t("Xarajatni o'chirish")}
                        onClick={() => void remove(row.id)}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
            <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
          </>
        )}
      </section>

      <Modal open={open} onClose={() => setOpen(false)} title={t("Xarajat qo'shish")}>
        {open && (
          <form onSubmit={create} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("Sana")}>
                <Input name="spent_on" type="date" required defaultValue={to} />
              </Field>
              <Field label={t("Xarajat turi")}>
                <Select name="category" defaultValue="other">
                  {CATEGORIES.map((key) => (
                    <option key={key} value={key}>
                      {t(CATEGORY_LABEL[key])}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field label={t("Summa")}>
              <Input name="amount" type="number" min={1} step="0.01" required />
            </Field>
            <Field label={t("Izoh")}>
              <Textarea name="note" maxLength={500} />
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" className="w-full" disabled={saving}>
              {t("Saqlash")}
            </Button>
          </form>
        )}
      </Modal>
    </div>
  );
}
