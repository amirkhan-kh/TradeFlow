"use client";

import { CircleCheck, Clock, Route, Timer, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { fmtDate, fmtMoney } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { usePaged } from "@/shared/lib/usePaged";
import { StatusBadge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Field, Textarea } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { Chips, KpiCard, PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { TerritorySelect, type TerritoryOption } from "@/shared/ui/SearchSelect";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

interface Delivery {
  id: number;
  order_id: number;
  order_number: string;
  status: string;
  total: number;
  client_name: string;
  region: string;
  territory_name: string | null;
  address: string | null;
  phone: string | null;
  courier_id: number | null;
  courier_name: string | null;
  vehicle: string | null;
  warehouse_name: string;
  weight_kg: number;
  scheduled_at: string;
  delivered_at: string | null;
  note: string | null;
  trip_id: number | null;
  trip_number: string | null;
  order_status: string;
}
interface Summary {
  summary: { pending: number; on_route: number; delivered_today: number; failed: number; on_time_pct: number | null };
}

export function DeliveriesView({ initialStatus = "" }: { initialStatus?: string }) {
  const t = useT();
  const [territory, setTerritory] = useState<TerritoryOption | null>(null);
  const list = usePaged<Delivery, Summary>("/deliveries", initialStatus, {
    territory_id: territory ? String(territory.id) : undefined,
  });
  const couriers = useApi<{ items: { id: number; full_name: string }[] }>("/users?role=courier&status=active");
  const [error, setError] = useState<string>();
  const [picked, setPicked] = useState<Record<number, number | null>>({});
  const [failFor, setFailFor] = useState<Delivery | null>(null);
  const s = list.data?.summary;

  async function patch(id: number, body: Record<string, unknown>) {
    setError(undefined);
    try {
      await api(`/deliveries/${id}`, { method: "PATCH", json: body });
      list.reload();
    } catch (e) {
      setError((e as Error).message);
      setPicked((p) => {
        const rest = { ...p };
        delete rest[id];
        return rest;
      });
    }
  }

  function assign(id: number, courierId: number | null) {
    setPicked((p) => ({ ...p, [id]: courierId }));
    patch(id, { courier_id: courierId });
  }

  return (
    <div className="animate-rise">
      <PageHeader title={t("Yetkazib berish")} description={t("Kuryerlar, marshrut holati va o'z vaqtida yetkazish ko'rsatkichi")} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <KpiCard label={t("Kutilmoqda")} value={s?.pending ?? "…"} icon={Clock} tone="navy" />
        <KpiCard label={t("Yo'lda")} value={s?.on_route ?? "…"} icon={Route} tone="amber" />
        <KpiCard label={t("Bugun yetkazildi")} value={s?.delivered_today ?? "…"} icon={CircleCheck} />
        <KpiCard label={t("Muvaffaqiyatsiz")} value={s?.failed ?? "…"} icon={TriangleAlert} tone="red" />
        <KpiCard label={t("O'z vaqtida")} value={s?.on_time_pct != null ? `${s.on_time_pct}%` : "…"} icon={Timer} />
      </div>
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="card">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <Chips
            options={[
              { value: "", label: t("Barchasi") },
              { value: "pending", label: t("Kutilmoqda") },
              { value: "on_route", label: t("Yo'lda") },
              { value: "delivered", label: t("Yetkazildi") },
              { value: "failed", label: t("Muvaffaqiyatsiz") },
            ]}
            value={list.status}
            onChange={list.setStatus}
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="w-full sm:w-52">
              <TerritorySelect
                params={{ active: "true" }}
                value={territory}
                onChange={(v) => {
                  setTerritory(v);
                  list.setPage(1);
                }}
                placeholder={t("Barcha hududlar")}
                aria-label={t("Hudud")}
              />
            </div>
            <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Buyurtma, mijoz, hudud…")} />
          </div>
        </div>
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.items.length ? (
          <Empty title={t("Yetkazish topilmadi")} />
        ) : (
          <>
            <Table head={[t("Buyurtma"), t("Mijoz / manzil"), t("Yuk"), t("Kuryer"), t("Reja"), t("Holat"), t("Amal")]}>
              {list.data.items.map((d) => (
                <tr key={d.id}>
                  <td>
                    <Link href={`/dashboard/orders/${d.order_id}`} className="font-semibold text-brand-700 hover:underline">
                      {d.order_number}
                    </Link>
                    <p className="text-xs text-ink-500">{d.warehouse_name}</p>
                    {d.trip_id && d.trip_number && (
                      <Link href={`/dashboard/trips/${d.trip_id}`} className="text-xs font-medium text-navy-700 hover:underline">
                        {t("Reys")} {d.trip_number}
                      </Link>
                    )}
                  </td>
                  <td>
                    <p className="font-medium text-ink-900">{d.client_name}</p>
                    <p className="text-xs text-ink-500">{d.address ?? d.territory_name ?? d.region}</p>
                  </td>
                  <td className="whitespace-nowrap text-ink-600">
                    <p className="tabular-nums">{t("{n} kg", { n: Number(d.weight_kg).toFixed(0) })}</p>
                    <p className="text-xs text-ink-400">{fmtMoney(d.total)}</p>
                  </td>
                  <td>
                    {d.status === "delivered" ? (
                      <span className="text-ink-600">{d.courier_name ?? "—"}</span>
                    ) : (
                      <select
                        value={(d.id in picked ? picked[d.id] : d.courier_id) ?? ""}
                        onChange={(e) => assign(d.id, e.target.value ? Number(e.target.value) : null)}
                        className="input h-8 w-40 py-0 text-xs"
                        aria-label={t("Kuryer")}
                      >
                        <option value="">{t("Biriktirilmagan")}</option>
                        {couriers.data?.items.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.full_name}
                          </option>
                        ))}
                      </select>
                    )}
                    {d.vehicle && <p className="mt-0.5 text-xs text-ink-400">{d.vehicle}</p>}
                  </td>
                  <td className="whitespace-nowrap text-ink-500">
                    {fmtDate(d.scheduled_at)}
                    {d.delivered_at && <p className="text-xs text-brand-700">✓ {fmtDate(d.delivered_at, true)}</p>}
                  </td>
                  <td>
                    <StatusBadge status={d.status} />
                  </td>
                  <td>
                    <div className="flex gap-1.5">
                      {d.status === "pending" && (
                        <Button size="sm" variant="secondary" onClick={() => patch(d.id, { status: "on_route" })}>
                          {t("Yo'lga chiqdi")}
                        </Button>
                      )}
                      {d.order_status !== "returned" && (d.status === "pending" || d.status === "on_route" || d.status === "failed") && (
                        <Button size="sm" onClick={() => patch(d.id, { status: "delivered" })}>
                          {t("Yetkazildi")}
                        </Button>
                      )}
                      {d.status === "on_route" && d.order_status !== "returned" && (
                        <Button size="sm" variant="ghost" onClick={() => setFailFor(d)}>
                          {t("Muvaffaqiyatsiz")}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
            <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
          </>
        )}
      </div>
      <FailDeliveryModal
        delivery={failFor}
        onClose={() => setFailFor(null)}
        onSubmit={async (note, restock) => {
          if (!failFor) return;
          await patch(failFor.id, { status: "failed", note, restock });
          setFailFor(null);
        }}
      />
    </div>
  );
}

function FailDeliveryModal({
  delivery,
  onClose,
  onSubmit,
}: {
  delivery: Delivery | null;
  onClose: () => void;
  onSubmit: (note: string, restock: boolean) => Promise<void>;
}) {
  const t = useT();
  const [note, setNote] = useState("");
  const [restock, setRestock] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!delivery) {
      setNote("");
      setRestock(false);
    }
  }, [delivery]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSubmit(note.trim() || "Mijoz qabul qilmadi", restock);
      setNote("");
      setRestock(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={!!delivery} onClose={onClose} title={t("Muvaffaqiyatsiz")} description={delivery?.order_number}>
      <form onSubmit={submit} className="space-y-3">
        <Field label={t("Izoh")}>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} />
        </Field>
        <label className="flex items-start gap-2 text-sm text-ink-800">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-brand-600"
            checked={restock}
            onChange={(e) => setRestock(e.target.checked)}
          />
          <span>
            <span className="font-semibold">{t("Omborga qaytarish")}</span>
            <span className="mt-0.5 block text-xs text-ink-500">
              {t("Tovar omborga qaytadi, mijoz qarzi kamayadi. To'lov yozilmaydi.")}
            </span>
          </span>
        </label>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("Bekor qilish")}
          </Button>
          <Button type="submit" variant="danger" disabled={saving}>
            {saving ? "…" : t("Tasdiqlash")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
