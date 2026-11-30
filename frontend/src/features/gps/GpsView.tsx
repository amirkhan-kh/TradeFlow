"use client";

import { Battery, MapPin, Radio } from "lucide-react";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { fmtDate } from "@/shared/lib/format";
import { statusOf } from "@/shared/lib/status";
import { useApi } from "@/shared/lib/useApi";
import { qs } from "@/shared/lib/api";
import { StatusBadge } from "@/shared/ui/Badge";
import { Chips, PageHeader, Table } from "@/shared/ui/Page";
import { Empty, ErrorState, Loading } from "@/shared/ui/States";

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

const FILTERS: { value: string; label: MsgKey }[] = [
  { value: "", label: "Barchasi" },
  { value: "online", label: "Online" },
  { value: "waiting", label: "Kutmoqda" },
  { value: "offline", label: "Offline" },
  { value: "sleeping", label: "Uxlayapti" },
];

export function GpsView() {
  const t = useT();
  const [status, setStatus] = useState("");
  const { data, error, loading, reload } = useApi<{ items: LocationRow[] }>(`/agents/locations${qs({ status: status || undefined })}`);

  const items = data?.items ?? [];

  return (
    <div className="animate-rise">
      <PageHeader
        title={t("GPS monitoring")}
        description={t("Agent va kuryer joylashuvi — xarita 6.1e da")}
      />
      <div className="card">
        <div className="border-b border-ink-100 p-4">
          <Chips options={FILTERS.map((f) => ({ ...f, label: t(f.label) }))} value={status} onChange={setStatus} />
        </div>
        {error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : loading && !data ? (
          <Loading />
        ) : !items.length ? (
          <Empty title={t("Joylashuv yo'q")} hint={t("Agentlar joylashuv yuborganida shu yerda ko'rinadi")} />
        ) : (
          <Table head={[t("Xodim"), t("Holat"), t("Batareya"), t("Aniqlik"), t("Oxirgi signal"), t("Koordinata")]}>
            {items.map((row) => {
              const tone = statusOf(row.status).tone;
              return (
                <tr key={row.user_id}>
                  <td>
                    <p className="font-semibold text-ink-900">{row.full_name}</p>
                    <p className="text-xs text-ink-500">
                      {t(statusOf(row.role).label)} · {row.territory_name ?? row.region ?? "—"}
                    </p>
                  </td>
                  <td>
                    <StatusBadge status={row.status} />
                  </td>
                  <td className="tabular-nums text-ink-700">
                    <span className="inline-flex items-center gap-1">
                      <Battery className={`size-3.5 ${tone === "red" ? "text-red-500" : "text-ink-400"}`} />
                      {row.battery_pct != null ? `${row.battery_pct}%` : "—"}
                    </span>
                  </td>
                  <td className="tabular-nums text-ink-600">
                    {row.accuracy_m != null ? `±${Math.round(row.accuracy_m)} m` : "—"}
                  </td>
                  <td className="whitespace-nowrap text-ink-500">{fmtDate(row.recorded_at, true)}</td>
                  <td className="font-mono text-xs text-ink-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3 text-ink-400" />
                      {Number(row.lat).toFixed(5)}, {Number(row.lng).toFixed(5)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </div>
      <p className="mt-3 flex items-center gap-2 text-xs text-ink-400">
        <Radio className="size-3.5" /> {t("Xarita pinlari keyingi bosqichda (6.1e)")}
      </p>
    </div>
  );
}
