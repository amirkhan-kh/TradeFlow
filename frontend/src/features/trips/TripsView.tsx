"use client";

import { ChevronDown, ChevronUp, Plus, Route } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { api } from "@/shared/lib/api";
import { fmtDate } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { usePaged } from "@/shared/lib/usePaged";
import { StatusBadge } from "@/shared/ui/Badge";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Field, Input, Select } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { Chips, PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

interface TripRow {
  id: number;
  number: string;
  trip_date: string;
  courier_id: number;
  courier_name: string;
  vehicle: string | null;
  status: string;
  stop_count: number;
  pending_stops: number;
}

interface DeliveryPick {
  id: number;
  order_number: string;
  client_name: string;
  region: string;
  territory_name: string | null;
  weight_kg: number;
  status: string;
  trip_id: number | null;
}

const FILTERS: { value: string; label: MsgKey }[] = [
  { value: "", label: "Barchasi" },
  { value: "draft", label: "Qoralama" },
  { value: "on_route", label: "Yo'lda" },
  { value: "done", label: "Bajarildi" },
  { value: "cancelled", label: "Bekor qilingan" },
];

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function TripsView() {
  const t = useT();
  const [date, setDate] = useState(todayIso);
  const extra = useMemo(() => ({ date }), [date]);
  const list = usePaged<TripRow>("/trips", "", extra);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();

  return (
    <div className="animate-rise">
      <PageHeader
        title={t("Reyslar")}
        description={t("Kuryer marshruti: yetkazishlarni reysga yig'ish")}
        actions={
          <Button onClick={() => setOpen(true)}>
            <Plus className="size-4" />
            {t("Reys yaratish")}
          </Button>
        }
      />
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="card">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <Chips options={FILTERS.map((f) => ({ ...f, label: t(f.label) }))} value={list.status} onChange={list.setStatus} />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                list.setPage(1);
              }}
              aria-label={t("Sana")}
              className="h-9 w-auto"
            />
            <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Reys yoki kuryer…")} />
          </div>
        </div>
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.items.length ? (
          <Empty title={t("Reys yo'q")} hint={t("Pending yetkazishlardan yangi reys yarating")} />
        ) : (
          <>
            <Table head={[t("Raqam"), t("Kuryer"), t("Sana"), t("Stop"), t("Holat"), t("Amal")]}>
              {list.data.items.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link href={`/dashboard/trips/${row.id}`} className="font-semibold text-brand-700 hover:underline">
                      {row.number}
                    </Link>
                    {row.vehicle && <p className="text-xs text-ink-400">{row.vehicle}</p>}
                  </td>
                  <td className="font-medium text-ink-800">{row.courier_name}</td>
                  <td className="whitespace-nowrap text-ink-500">{fmtDate(row.trip_date)}</td>
                  <td className="tabular-nums text-ink-600">
                    {row.stop_count}
                    {row.pending_stops > 0 && (
                      <span className="ml-1 text-xs text-ink-400">({t("{n} kutilmoqda", { n: row.pending_stops })})</span>
                    )}
                  </td>
                  <td>
                    <StatusBadge status={row.status} />
                  </td>
                  <td>
                    <ButtonLink size="sm" variant="secondary" href={`/dashboard/trips/${row.id}`}>
                      {t("Ochish")}
                    </ButtonLink>
                  </td>
                </tr>
              ))}
            </Table>
            <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
          </>
        )}
      </div>

      <CreateTripModal
        open={open}
        onClose={() => setOpen(false)}
        defaultDate={date}
        onCreated={() => {
          setOpen(false);
          list.reload();
        }}
        onError={setError}
      />
    </div>
  );
}

function CreateTripModal({
  open,
  onClose,
  defaultDate,
  onCreated,
  onError,
}: {
  open: boolean;
  onClose: () => void;
  defaultDate: string;
  onCreated: () => void;
  onError: (msg: string) => void;
}) {
  const t = useT();
  const couriers = useApi<{ items: { id: number; full_name: string }[] }>(open ? "/users?role=courier&status=active" : null);
  const pending = useApi<{ items: DeliveryPick[] }>(open ? "/deliveries?status=pending&limit=100" : null);
  const [tripDate, setTripDate] = useState(defaultDate);
  const [courierId, setCourierId] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [picked, setPicked] = useState<DeliveryPick[]>([]);
  const [saving, setSaving] = useState(false);
  const [localError, setLocalError] = useState<string>();

  const available = useMemo(() => {
    const ids = new Set(picked.map((p) => p.id));
    return (pending.data?.items ?? []).filter((d) => !ids.has(d.id) && !d.trip_id);
  }, [pending.data, picked]);

  function reset() {
    setTripDate(defaultDate);
    setCourierId("");
    setVehicle("");
    setPicked([]);
    setLocalError(undefined);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!courierId) {
      setLocalError(t("Kuryer tanlang"));
      return;
    }
    if (!picked.length) {
      setLocalError(t("Kamida bitta yetkazish tanlang"));
      return;
    }
    setSaving(true);
    setLocalError(undefined);
    onError("");
    try {
      await api("/trips", {
        method: "POST",
        json: {
          trip_date: tripDate,
          courier_id: Number(courierId),
          vehicle: vehicle || null,
          delivery_ids: picked.map((p) => p.id),
        },
      });
      reset();
      onCreated();
    } catch (err) {
      const msg = (err as Error).message;
      setLocalError(msg);
      onError(msg);
    } finally {
      setSaving(false);
    }
  }

  function move(index: number, dir: -1 | 1) {
    const next = index + dir;
    if (next < 0 || next >= picked.length) return;
    setPicked((rows) => {
      const copy = [...rows];
      const tmp = copy[index];
      copy[index] = copy[next];
      copy[next] = tmp;
      return copy;
    });
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title={t("Reys yaratish")}
      description={t("Sana, kuryer va pending yetkazishlarni tanlang")}
      wide
    >
      <form onSubmit={submit} className="space-y-4">
        {localError && <Alert>{localError}</Alert>}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={t("Sana")}>
            <Input type="date" required value={tripDate} onChange={(e) => setTripDate(e.target.value)} />
          </Field>
          <Field label={t("Kuryer")}>
            <Select required value={courierId} onChange={(e) => setCourierId(e.target.value)} aria-label={t("Kuryer")}>
              <option value="">{t("Tanlang…")}</option>
              {couriers.data?.items.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t("Transport")}>
            <Input value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="01 A 123 BC" maxLength={40} />
          </Field>
        </div>

        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border border-ink-100">
            <p className="border-b border-ink-100 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-ink-500">
              {t("Pending yetkazishlar")}
            </p>
            <ul className="max-h-64 overflow-y-auto divide-y divide-ink-100">
              {!pending.data && <li className="p-3 text-sm text-ink-400">…</li>}
              {pending.data && !available.length && (
                <li className="p-3 text-sm text-ink-500">{t("Bo'sh")}</li>
              )}
              {available.map((d) => (
                <li key={d.id} className="flex items-start justify-between gap-2 px-3 py-2">
                  <div>
                    <p className="text-sm font-semibold text-ink-900">{d.order_number}</p>
                    <p className="text-xs text-ink-500">
                      {d.client_name} · {d.territory_name ?? d.region} · {Number(d.weight_kg).toFixed(0)} kg
                    </p>
                  </div>
                  <Button type="button" size="sm" variant="secondary" onClick={() => setPicked((p) => [...p, d])}>
                    {t("Qo'shish")}
                  </Button>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-ink-100">
            <p className="border-b border-ink-100 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-ink-500">
              {t("Reys tartibi")} ({picked.length})
            </p>
            <ul className="max-h-64 overflow-y-auto divide-y divide-ink-100">
              {!picked.length && <li className="p-3 text-sm text-ink-500">{t("Hali tanlanmagan")}</li>}
              {picked.map((d, i) => (
                <li key={d.id} className="flex items-center gap-2 px-3 py-2">
                  <span className="w-6 text-xs font-bold text-ink-400">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink-900">{d.order_number}</p>
                    <p className="truncate text-xs text-ink-500">{d.client_name}</p>
                  </div>
                  <div className="flex gap-1">
                    <Button type="button" size="sm" variant="ghost" aria-label={t("Yuqoriga")} onClick={() => move(i, -1)}>
                      <ChevronUp className="size-3.5" />
                    </Button>
                    <Button type="button" size="sm" variant="ghost" aria-label={t("Pastga")} onClick={() => move(i, 1)}>
                      <ChevronDown className="size-3.5" />
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setPicked((p) => p.filter((x) => x.id !== d.id))}>
                      {t("O'chirish")}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={() => { reset(); onClose(); }}>
            {t("Bekor qilish")}
          </Button>
          <Button type="submit" disabled={saving}>
            <Route className="size-4" />
            {saving ? "…" : t("Yaratish")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
