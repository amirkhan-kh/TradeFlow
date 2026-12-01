"use client";

import { ArrowLeft, Check, Play, XCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { OptimizeRoute } from "@/features/trips/OptimizeRoute";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { fmtDate } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { StatusBadge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Field, Select, Textarea } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { PageHeader } from "@/shared/ui/Page";
import { Alert, ErrorState, Loading } from "@/shared/ui/States";

interface Stop {
  id: number;
  position: number;
  delivery_id: number;
  status: string;
  note: string | null;
  order_id: number;
  order_number: string;
  client_name: string;
  region: string;
  territory_name: string | null;
  address: string | null;
  weight_kg: number;
  delivery_status: string;
}

interface Trip {
  id: number;
  number: string;
  trip_date: string;
  courier_id: number;
  courier_name: string;
  vehicle: string | null;
  status: string;
  notes: string | null;
  warehouse_name: string | null;
  stops: Stop[];
}

export function TripDetail({ id }: { id: number }) {
  const t = useT();
  const me = useApi<{ user: { role: string } }>("/auth/me");
  const role = me.data?.user.role;
  const { data, error, loading, reload } = useApi<Trip>(`/trips/${id}`);
  const [banner, setBanner] = useState<string>();
  const [failFor, setFailFor] = useState<Stop | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(path: string, body?: Record<string, unknown>) {
    setBusy(true);
    setBanner(undefined);
    try {
      await api(path, { method: "POST", json: body ?? {} });
      reload();
    } catch (e) {
      setBanner((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;

  return (
    <div className="animate-rise">
      <Link href="/dashboard/trips" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />
        {t("Reyslar")}
      </Link>
      <PageHeader
        title={data.number}
        description={`${fmtDate(data.trip_date)} · ${data.courier_name}${data.vehicle ? ` · ${data.vehicle}` : ""}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <StatusBadge status={data.status} />
            {(role === "admin" || role === "manager") &&
              (data.status === "draft" || data.status === "on_route") &&
              data.stops.some((s) => s.status === "pending") && (
                <OptimizeRoute tripId={id} onApplied={reload} onError={setBanner} />
              )}
            {data.status === "draft" && (
              <Button disabled={busy} onClick={() => run(`/trips/${id}/start`)}>
                <Play className="size-4" />
                {t("Boshlash")}
              </Button>
            )}
            {(data.status === "draft" || data.status === "on_route") && (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  if (confirm(t("Reysni bekor qilasizmi?"))) {
                    api(`/trips/${id}`, { method: "PATCH", json: { status: "cancelled" } })
                      .then(() => reload())
                      .catch((e) => setBanner((e as Error).message));
                  }
                }}
              >
                {t("Bekor qilish")}
              </Button>
            )}
          </div>
        }
      />

      {banner && (
        <div className="mb-4">
          <Alert>{banner}</Alert>
        </div>
      )}

      <div className="card">
        <div className="border-b border-ink-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-ink-800">{t("Stoplar")}</h2>
          <p className="text-xs text-ink-500">{t("{n} ta nuqta", { n: data.stops.length })}</p>
        </div>
        <ol className="divide-y divide-ink-100">
          {data.stops.map((s) => (
            <li key={s.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex gap-3">
                <span className="mt-0.5 grid size-7 place-items-center rounded-full bg-ink-100 text-xs font-bold text-ink-600">
                  {s.position}
                </span>
                <div>
                  <p className="font-semibold text-ink-900">
                    <Link href={`/dashboard/orders/${s.order_id}`} className="text-brand-700 hover:underline">
                      {s.order_number}
                    </Link>
                    <span className="ml-2 text-sm font-medium text-ink-700">{s.client_name}</span>
                  </p>
                  <p className="text-xs text-ink-500">
                    {s.address ?? s.territory_name ?? s.region} · {Number(s.weight_kg).toFixed(0)} kg
                  </p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    <StatusBadge status={s.status} />
                    <span className="text-xs text-ink-400">{t("Yetkazish")}: {t(
                      // reuse delivery status label via StatusBadge text path
                      s.delivery_status === "pending"
                        ? "Kutilmoqda"
                        : s.delivery_status === "on_route"
                          ? "Yo'lda"
                          : s.delivery_status === "delivered"
                            ? "Yetkazildi"
                            : "Muvaffaqiyatsiz",
                    )}</span>
                  </div>
                  {s.note && <p className="mt-1 text-xs text-ink-500">{s.note}</p>}
                </div>
              </div>
              {data.status === "on_route" && s.status === "pending" && (
                <div className="flex gap-2 sm:shrink-0">
                  <Button size="sm" disabled={busy} onClick={() => run(`/trips/${id}/stops/${s.id}/complete`, { result: "done" })}>
                    <Check className="size-3.5" />
                    {t("Yetkazildi")}
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => setFailFor(s)}>
                    <XCircle className="size-3.5" />
                    {t("Muvaffaqiyatsiz")}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      </div>

      <FailStopModal
        open={!!failFor}
        stop={failFor}
        onClose={() => setFailFor(null)}
        onSubmit={async (note, restock) => {
          if (!failFor) return;
          await run(`/trips/${id}/stops/${failFor.id}/complete`, { result: "failed", note, restock });
          setFailFor(null);
        }}
      />
    </div>
  );
}

function FailStopModal({
  open,
  stop,
  onClose,
  onSubmit,
}: {
  open: boolean;
  stop: Stop | null;
  onClose: () => void;
  onSubmit: (note: string, restock: boolean) => Promise<void>;
}) {
  const t = useT();
  const reasons = useApi<{ items: { id: number; name: string }[] }>(
    open ? "/catalogs/refusal-reasons?active=true&limit=100" : null,
  );
  const [reasonId, setReasonId] = useState("");
  const [note, setNote] = useState("");
  const [restock, setRestock] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string>();

  useEffect(() => {
    if (!open) {
      setReasonId("");
      setNote("");
      setRestock(false);
      setErr(undefined);
    }
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const reason = reasons.data?.items.find((r) => String(r.id) === reasonId);
    const text = [reason?.name, note].filter(Boolean).join(" — ");
    if (!text) {
      setErr(t("Sabab yoki izoh kiriting"));
      return;
    }
    setSaving(true);
    setErr(undefined);
    try {
      await onSubmit(text, restock);
      setReasonId("");
      setNote("");
      setRestock(false);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={t("Stop muvaffaqiyatsiz")} description={stop?.order_number}>
      <form onSubmit={submit} className="space-y-3">
        {err && <Alert>{err}</Alert>}
        <Field label={t("Rad sababi")}>
          <Select value={reasonId} onChange={(e) => setReasonId(e.target.value)} aria-label={t("Rad sababi")}>
            <option value="">{t("Tanlang…")}</option>
            {reasons.data?.items.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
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
