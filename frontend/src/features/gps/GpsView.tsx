"use client";

import dynamic from "next/dynamic";
import { Battery, MapPin, Radio, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { fmtDate } from "@/shared/lib/format";
import { statusOf } from "@/shared/lib/status";
import { useApi } from "@/shared/lib/useApi";
import { qs } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { StatusBadge } from "@/shared/ui/Badge";
import { Chips, PageHeader } from "@/shared/ui/Page";
import { Empty, ErrorState, Loading } from "@/shared/ui/States";
import type { AgentPin, OrderPin } from "./GpsMap";

const GpsMap = dynamic(() => import("./GpsMap").then((m) => m.GpsMap), {
  ssr: false,
  loading: () => (
    <div className="flex h-full items-center justify-center text-sm text-ink-400">
      …
    </div>
  ),
});

interface LocationRow {
  user_id: number;
  full_name: string;
  role: string;
  phone: string | null;
  region: string | null;
  territory_name: string | null;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  battery_pct: number | null;
  status: string;
  recorded_at: string;
}

interface DeliveryRow {
  id: number;
  order_number: string;
  status: string;
  client_name: string;
  territory_name: string | null;
  region: string | null;
  client_lat: number | null;
  client_lng: number | null;
}

const FILTERS: { value: string; label: MsgKey }[] = [
  { value: "", label: "Barchasi" },
  { value: "online", label: "Online" },
  { value: "waiting", label: "Kutmoqda" },
  { value: "offline", label: "Offline" },
  { value: "sleeping", label: "Uxlayapti" },
];

const POLL_MS = 30_000;

export function GpsView() {
  const t = useT();
  const [status, setStatus] = useState("");
  const [focusId, setFocusId] = useState<number | null>(null);
  const [nowLabel, setNowLabel] = useState(() => fmtDate(new Date().toISOString(), true));

  const { data, error, loading, reload } = useApi<{ items: LocationRow[] }>("/agents/locations");
  const pending = useApi<{ items: DeliveryRow[] }>(`/deliveries${qs({ status: "pending", limit: 100 })}`);
  const onRoute = useApi<{ items: DeliveryRow[] }>(`/deliveries${qs({ status: "on_route", limit: 100 })}`);

  useEffect(() => {
    const id = window.setInterval(() => {
      reload();
      pending.reload();
      onRoute.reload();
      setNowLabel(fmtDate(new Date().toISOString(), true));
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [reload, pending.reload, onRoute.reload]);

  const allItems = data?.items ?? [];
  const items = useMemo(
    () => (status ? allItems.filter((r) => r.status === status) : allItems),
    [allItems, status],
  );

  const counts = useMemo(() => {
    const base = { online: 0, waiting: 0, offline: 0, sleeping: 0 };
    for (const row of allItems) {
      if (row.status in base) base[row.status as keyof typeof base] += 1;
    }
    return base;
  }, [allItems]);

  const agentPins: AgentPin[] = useMemo(
    () =>
      items.map((row) => ({
        user_id: row.user_id,
        full_name: row.full_name,
        status: row.status,
        lat: Number(row.lat),
        lng: Number(row.lng),
        battery_pct: row.battery_pct,
        accuracy_m: row.accuracy_m,
        recorded_at: row.recorded_at,
        popupHtml: [
          `<strong>${escapeHtml(row.full_name)}</strong>`,
          `<div>${escapeHtml(t(statusOf(row.status).label))}</div>`,
          `<div>${escapeHtml(t("Batareya"))}: ${row.battery_pct != null ? `${row.battery_pct}%` : "—"}</div>`,
          `<div>${escapeHtml(t("Aniqlik"))}: ${row.accuracy_m != null ? `±${Math.round(row.accuracy_m)} m` : "—"}</div>`,
          `<div>${escapeHtml(t("Oxirgi signal"))}: ${escapeHtml(fmtDate(row.recorded_at, true))}</div>`,
        ].join(""),
      })),
    [items, t],
  );

  const orderPins: OrderPin[] = useMemo(() => {
    const rows = [...(pending.data?.items ?? []), ...(onRoute.data?.items ?? [])];
    const out: OrderPin[] = [];
    for (const d of rows) {
      const lat = d.client_lat != null ? Number(d.client_lat) : NaN;
      const lng = d.client_lng != null ? Number(d.client_lng) : NaN;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      out.push({
        id: d.id,
        lat,
        lng,
        popupHtml: [
          `<strong>${escapeHtml(d.order_number)}</strong>`,
          `<div>${escapeHtml(d.client_name)}</div>`,
          `<div>${escapeHtml(t(statusOf(d.status).label))}</div>`,
          `<div>${escapeHtml(d.territory_name ?? d.region ?? "—")}</div>`,
        ].join(""),
      });
    }
    return out;
  }, [pending.data, onRoute.data, t]);

  function refresh() {
    reload();
    pending.reload();
    onRoute.reload();
    setNowLabel(fmtDate(new Date().toISOString(), true));
  }

  return (
    <div className="animate-rise flex min-h-[calc(100vh-7rem)] flex-col gap-3 lg:min-h-[calc(100vh-6rem)]">
      <PageHeader
        title={t("GPS monitoring")}
        description={t("Agent va kuryer joylashuvi xaritada")}
        actions={
          <Button variant="secondary" size="sm" onClick={refresh} aria-label={t("Yangilash")}>
            <RefreshCw className="size-3.5" />
            {t("Yangilash")}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3 text-xs text-ink-500">
        <span className="inline-flex items-center gap-1.5">
          <Radio className="size-3.5" />
          {t("Yangilangan")}: {nowLabel}
        </span>
        <span className="inline-flex items-center gap-3">
          <LegendDot color="#16a34a" label={t("Online")} count={counts.online} />
          <LegendDot color="#d97706" label={t("Kutmoqda")} count={counts.waiting} />
          <LegendDot color="#64748b" label={t("Offline")} count={counts.offline} />
          <LegendDot color="#7c3aed" label={t("Uxlayapti")} count={counts.sleeping} />
          <LegendDot color="#2563eb" label={t("Buyurtma pinlari")} ring count={orderPins.length} />
        </span>
      </div>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="card relative min-h-[360px] overflow-hidden p-0 lg:min-h-0">
          {error ? (
            <div className="p-4">
              <ErrorState message={error} onRetry={refresh} />
            </div>
          ) : (
            <GpsMap agents={agentPins} orders={orderPins} focusId={focusId} />
          )}
        </div>

        <aside className="card flex max-h-[420px] flex-col overflow-hidden lg:max-h-none">
          <div className="border-b border-ink-100 p-3">
            <Chips options={FILTERS.map((f) => ({ ...f, label: t(f.label) }))} value={status} onChange={setStatus} />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {error ? null : loading && !data ? (
              <Loading />
            ) : !items.length ? (
              <Empty title={t("Joylashuv yo'q")} hint={t("Agentlar joylashuv yuborganida shu yerda ko'rinadi")} />
            ) : (
              <ul className="divide-y divide-ink-100">
                {items.map((row) => {
                  const active = focusId === row.user_id;
                  return (
                    <li key={row.user_id}>
                      <button
                        type="button"
                        onClick={() => setFocusId(row.user_id)}
                        className={`flex w-full flex-col gap-1 px-3 py-2.5 text-left transition hover:bg-brand-50/60 ${
                          active ? "bg-brand-50" : ""
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-ink-900">{row.full_name}</p>
                            <p className="text-xs text-ink-500">
                              {t(statusOf(row.role).label)} · {row.territory_name ?? row.region ?? "—"}
                            </p>
                          </div>
                          <StatusBadge status={row.status} />
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-500">
                          <span className="inline-flex items-center gap-1">
                            <Battery className="size-3" />
                            {row.battery_pct != null ? `${row.battery_pct}%` : "—"}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="size-3" />
                            {Number(row.lat).toFixed(4)}, {Number(row.lng).toFixed(4)}
                          </span>
                          <span>{fmtDate(row.recorded_at, true)}</span>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function LegendDot({
  color,
  label,
  count,
  ring,
}: {
  color: string;
  label: string;
  count: number;
  ring?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="inline-block size-2.5 rounded-full"
        style={
          ring
            ? { background: "#fff", border: `2px solid ${color}` }
            : { background: color }
        }
        aria-hidden
      />
      {label} · {count}
    </span>
  );
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
