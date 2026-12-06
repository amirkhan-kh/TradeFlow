"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { dayLabel, fmtNum } from "@/shared/lib/format";
import { usePaged } from "@/shared/lib/usePaged";
import { Button } from "@/shared/ui/Button";
import { Field, Input, Select, Textarea } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { SearchSelect } from "@/shared/ui/SearchSelect";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

interface Holding {
  user_id: number;
  full_name: string;
  product_id: number;
  product_name: string;
  quantity: number;
}

interface Entry {
  id: number;
  kind: "give" | "takeback";
  quantity: number;
  occurred_on: string;
  warehouse_name: string;
  product_name: string;
}

interface Named {
  id: number;
  name: string;
}

interface Person {
  id: number;
  full_name: string;
  role: string;
}

function today() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function AgentAllocation() {
  const t = useT();
  const list = usePaged<Holding>("/agent-allocations");
  const [creating, setCreating] = useState(false);
  const [holder, setHolder] = useState<Holding | null>(null);

  return (
    <div>
      <PageHeader title={t("Agent taqsimoti")} description={t("Ombordan agentga. Mijoz qarzi yozilmaydi.")} />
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
            <Table head={[t("Agent"), t("Tovar"), t("Miqdor"), ""]}>
              {list.data.items.map((row) => (
                <tr key={`${row.user_id}-${row.product_id}`}>
                  <td className="font-semibold text-ink-900">{row.full_name}</td>
                  <td className="text-ink-700">{row.product_name}</td>
                  <td className="text-ink-700">{fmtNum(row.quantity)}</td>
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
      <Modal open={creating} onClose={() => setCreating(false)} title={t("Taqsimot yozuvi")}>
        {creating && (
          <EntryForm
            onDone={() => {
              setCreating(false);
              list.reload();
            }}
          />
        )}
      </Modal>
      <Modal open={holder !== null} onClose={() => setHolder(null)} title={holder ? `${holder.full_name}` : t("Yozuvlar")}>
        {holder && <Ledger userId={holder.user_id} />}
      </Modal>
    </div>
  );
}

function Ledger({ userId }: { userId: number }) {
  const t = useT();
  const list = usePaged<Entry>("/agent-allocations/ledger", "", { user_id: String(userId) });
  return list.error ? (
    <ErrorState message={list.error} onRetry={list.reload} />
  ) : list.loading && !list.data ? (
    <Loading />
  ) : !list.data?.items.length ? (
    <Empty title={t("Yozuv topilmadi")} />
  ) : (
    <Table head={[t("Sana"), t("Tovar"), t("Tur"), t("Miqdor"), t("Ombor")]}>
      {list.data.items.map((row) => (
        <tr key={row.id}>
          <td className="text-ink-700">{dayLabel(row.occurred_on)}</td>
          <td className="text-ink-700">{row.product_name}</td>
          <td className="text-ink-700">{row.kind === "give" ? t("Agentga berish") : t("Omborga qaytarish")}</td>
          <td className="font-semibold text-ink-900">{fmtNum(row.quantity)}</td>
          <td className="text-ink-700">{row.warehouse_name}</td>
        </tr>
      ))}
    </Table>
  );
}

function EntryForm({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [agent, setAgent] = useState<Person | null>(null);
  const [product, setProduct] = useState<Named | null>(null);
  const [warehouse, setWarehouse] = useState<Named | null>(null);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!agent || !product || !warehouse) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSaving(true);
    setError(undefined);
    try {
      await api("/agent-allocations", {
        method: "POST",
        json: {
          user_id: agent.id,
          product_id: product.id,
          warehouse_id: warehouse.id,
          kind: f.kind,
          quantity: Number(f.quantity),
          note: f.note,
          occurred_on: f.occurred_on,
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
      <Field label={t("Agent")}>
        <SearchSelect path="/users" params={{ role: "agent" }} value={agent} onChange={setAgent} display={(item) => item.full_name} required aria-label={t("Agent")} />
      </Field>
      <Field label={t("Tovar")}>
        <SearchSelect path="/products" params={{ active: "true" }} value={product} onChange={setProduct} display={(item) => item.name} required aria-label={t("Tovar")} />
      </Field>
      <Field label={t("Ombor")}>
        <SearchSelect path="/warehouses" params={{ active: "true" }} value={warehouse} onChange={setWarehouse} display={(item) => item.name} required aria-label={t("Ombor")} />
      </Field>
      <Field label={t("Tur")}>
        <Select name="kind" defaultValue="give">
          <option value="give">{t("Agentga berish")}</option>
          <option value="takeback">{t("Omborga qaytarish")}</option>
        </Select>
      </Field>
      <Field label={t("Miqdor")}>
        <Input name="quantity" type="number" required min={1} step={1} />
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
