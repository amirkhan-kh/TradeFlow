"use client";

import { ArrowUpRight, ClipboardCheck, HandCoins, MessageSquare, RefreshCw, Route, TrendingUp, Warehouse } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { api, ApiError } from "@/shared/lib/api";
import { fmtDate, fmtMoney } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { PageHeader } from "@/shared/ui/Page";
import { Alert, ErrorState, Skeleton } from "@/shared/ui/States";
import type { Finding, InsightAgent, InsightsData, Severity } from "./types";

const ICONS: Record<InsightAgent["key"], typeof Warehouse> = {
  stock: Warehouse,
  finance: HandCoins,
  audit: ClipboardCheck,
  sales: TrendingUp,
  logistics: Route,
};

const SEV: Record<Severity, { label: MsgKey; signals: MsgKey; cls: string; bar: string }> = {
  high: { label: "Muhim", signals: "Muhim signallar", cls: "bg-red-50 text-red-700 ring-red-200", bar: "bg-red-500" },
  medium: { label: "O'rta", signals: "O'rta signallar", cls: "bg-amber-50 text-amber-700 ring-amber-200", bar: "bg-amber-400" },
  low: { label: "Ma'lumot", signals: "Ma'lumot signallari", cls: "bg-sky-50 text-sky-700 ring-sky-200", bar: "bg-sky-400" },
};

export function InsightsView() {
  const t = useT();
  const router = useRouter();
  const { data, error, loading, reload } = useApi<InsightsData>("/insights");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  if (error) return <ErrorState message={error} onRetry={reload} />;

  const all = data?.agents.flatMap((a) => a.findings) ?? [];
  const count = (s: Severity) => all.filter((f) => f.severity === s).length;

  async function runAction(f: Finding) {
    if (!f.action || busyKey) return;
    setActionError(null);
    setBusyKey(f.key);
    try {
      const res = await api<{ href: string }>("/insights/actions", {
        method: "POST",
        json: {
          agent: "audit",
          type: f.action.type,
          warehouse_id: f.action.warehouse_id,
          auditor_id: f.action.auditor_id ?? null,
        },
      });
      router.push(res.href);
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : t("Xatolik yuz berdi"));
      setBusyKey(null);
    }
  }

  return (
    <div className="animate-rise">
      <PageHeader
        title={t("Aqlli agentlar")}
        description={t("Avtomatik tahlilchilar ombor, moliya, audit, sotuv va logistika ma'lumotlarini doimiy kuzatadi")}
        actions={
          <div className="flex flex-wrap gap-2">
            <ButtonLink href="/dashboard/assistant" variant="primary" size="md">
              <MessageSquare className="size-4" /> {t("Agent bilan gaplashish")}
            </ButtonLink>
            <Button variant="secondary" onClick={reload} disabled={loading}>
              <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> {t("Qayta tahlil")}
            </Button>
          </div>
        }
      />

      {actionError && (
        <div className="mb-4">
          <Alert>{actionError}</Alert>
        </div>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white sm:col-span-2 lg:col-span-1">
          <p className="text-sm text-brand-100">{t("Keyingi oy tushum prognozi")}</p>
          <p className="mt-2 text-2xl font-extrabold">{data ? fmtMoney(data.forecast_next_month) : "…"}</p>
          <p className="mt-1 text-xs text-brand-200">{data && t("Tahlil: {date}", { date: fmtDate(data.generated_at, true) })}</p>
        </div>
        {(["high", "medium", "low"] as Severity[]).map((s) => (
          <div key={s} className="card p-5">
            <p className="text-sm text-ink-500">{t(SEV[s].signals)}</p>
            <p className="mt-2 text-2xl font-extrabold text-ink-900">{data ? count(s) : "…"}</p>
            <div className={`mt-3 h-1.5 w-12 rounded-full ${SEV[s].bar}`} />
          </div>
        ))}
      </div>

      {/* Mobile: 1 col; desktop: 2 col. Audit card gets action buttons. */}
      <div className="grid gap-6 lg:grid-cols-2">
        {loading && !data
          ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-72" />)
          : data?.agents.map((a) => {
              const Icon = ICONS[a.key];
              return (
                <section key={a.key} className="card overflow-hidden" data-agent={a.key}>
                  <header className="flex items-center gap-3 border-b border-ink-100 bg-gradient-to-r from-brand-50/80 to-white px-4 py-4 sm:px-5">
                    <span className="relative grid size-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-white">
                      <Icon className="size-5" />
                      <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-white bg-brand-400" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="font-bold text-ink-900">{a.name}</h2>
                      <p className="truncate text-xs text-ink-500">{a.role}</p>
                    </div>
                    <span className="ml-auto rounded-full bg-white px-2.5 py-1 text-xs font-bold text-ink-700 ring-1 ring-ink-200">{a.findings.length}</span>
                  </header>
                  {a.findings.length === 0 ? (
                    <p className="px-5 py-8 text-center text-sm text-ink-500">✓ {t("Hammasi joyida — muammo topilmadi")}</p>
                  ) : (
                    <ul className="divide-y divide-ink-100">
                      {a.findings.map((f) => (
                        <li key={f.key} className="px-4 py-3.5 sm:px-5">
                          <div className="flex gap-3">
                            <span className={`mt-1.5 h-8 w-1 shrink-0 rounded-full ${SEV[f.severity].bar}`} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start gap-2">
                                <p className="text-sm font-semibold text-ink-900">{f.title}</p>
                                <span className={`ml-auto shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ring-inset ${SEV[f.severity].cls}`}>
                                  {t(SEV[f.severity].label)}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs leading-relaxed text-ink-500">{f.detail}</p>
                              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                                {f.action ? (
                                  <Button
                                    size="sm"
                                    className="w-full sm:w-auto"
                                    disabled={busyKey === f.key}
                                    onClick={() => runAction(f)}
                                  >
                                    {busyKey === f.key ? t("Yuklanmoqda…") : f.action.label}
                                  </Button>
                                ) : (
                                  <Link
                                    href={f.href}
                                    className="inline-flex items-center justify-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800 sm:justify-start"
                                  >
                                    {t("Ochish")} <ArrowUpRight className="size-3.5" />
                                  </Link>
                                )}
                              </div>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
      </div>
    </div>
  );
}
