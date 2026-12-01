"use client";

import { Route } from "lucide-react";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { Modal } from "@/shared/ui/Modal";
import { Alert } from "@/shared/ui/States";

interface StopPreview {
  stop_id: number;
  position: number;
  client_name: string;
  order_number: string;
  status: string;
}

interface Plan {
  origin: "warehouse" | "first_stop";
  reason: "too_few" | "already_short" | "improved";
  unchanged: boolean;
  distance_before_km: number;
  distance_after_km: number;
  saved_km: number;
  before: StopPreview[];
  after: StopPreview[];
}

export function OptimizeRoute({
  tripId,
  onApplied,
  onError,
}: {
  tripId: number;
  onApplied: () => void;
  onError: (message: string) => void;
}) {
  const t = useT();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();

  async function preview() {
    setBusy(true);
    setErr(undefined);
    try {
      const next = await api<Plan>(`/trips/${tripId}/optimize`, { method: "POST", json: {} });
      setPlan(next);
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!plan || plan.reason !== "improved") return;
    setBusy(true);
    setErr(undefined);
    try {
      await api(`/trips/${tripId}/stops/reorder`, {
        method: "PATCH",
        json: { stop_ids: plan.after.map((s) => s.stop_id) },
      });
      setPlan(null);
      onApplied();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="secondary" disabled={busy} onClick={preview}>
        <Route className="size-4" />
        {t("Marshrutni optimallashtirish")}
      </Button>
      <Modal
        open={!!plan}
        onClose={() => {
          if (!busy) setPlan(null);
        }}
        title={t("Marshrutni optimallashtirish")}
        wide
      >
        {plan && (
          <div className="space-y-4">
            {err && <Alert>{err}</Alert>}
            <p className="text-sm text-ink-600">
              {plan.reason === "too_few"
                ? t("Ochiq stop yetarli emas")
                : plan.reason === "already_short"
                  ? t("Tartib o'zgarmaydi — marshrut allaqachon qisqa")
                  : t("Taxminan {km} km qisqaroq", { km: plan.saved_km })}
            </p>
            <p className="text-xs text-ink-500">
              {t("Qolgan yo'l: {before} km → {after} km", {
                before: plan.distance_before_km,
                after: plan.distance_after_km,
              })}
              {" · "}
              {plan.origin === "warehouse" ? t("Boshlang'ich nuqta: ombor") : t("Boshlang'ich nuqta: birinchi stop")}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <OrderList title={t("Joriy tartib")} rows={plan.before} other={plan.after} />
              <OrderList title={t("Taklif etilgan tartib")} rows={plan.after} other={plan.before} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setPlan(null)}>
                {t("Bekor qilish")}
              </Button>
              {plan.reason === "improved" && (
                <Button type="button" disabled={busy} onClick={confirm}>
                  {busy ? "…" : t("Tasdiqlash")}
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

function OrderList({ title, rows, other }: { title: string; rows: StopPreview[]; other: StopPreview[] }) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-500">{title}</p>
      <ol className="max-h-64 space-y-1 overflow-auto text-sm">
        {rows.map((s, i) => {
          const moved = other[i]?.stop_id !== s.stop_id;
          return (
            <li key={s.stop_id} className={moved ? "font-semibold text-brand-800" : "text-ink-700"}>
              {s.position}. {s.client_name}
              <span className="ml-1 font-normal text-ink-400">{s.order_number}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
