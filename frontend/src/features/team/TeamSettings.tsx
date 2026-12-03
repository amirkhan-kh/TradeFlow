"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { api } from "@/shared/lib/api";
import { useApi } from "@/shared/lib/useApi";
import { Button } from "@/shared/ui/Button";
import { Field, Input, Select } from "@/shared/ui/Field";
import { PageHeader } from "@/shared/ui/Page";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

const ROLES = ["agent", "courier", "manager"] as const;
type Role = (typeof ROLES)[number];
type Tab = Role | "team";

const ROLE_LABEL: Record<Role, MsgKey> = { agent: "Agent", courier: "Kuryer", manager: "Menejer" };

const METRIC: Record<string, MsgKey> = {
  revenue: "Oylik sotuv",
  orders: "Buyurtma soni",
  visits: "Bajarilgan tashriflar",
  delivered: "Yetkazilganlar",
  failed: "Muvaffaqiyatsiz yetkazish",
  team_revenue: "Jamoa sotuvi",
  team_orders: "Jamoa buyurtmalari",
};

interface Kpi {
  id: number;
  role: Role;
  metric: string;
  plan_source: "manual" | "monthly_plan";
  plan: number;
  active: boolean;
}

interface Person {
  id: number;
  full_name: string;
  active?: boolean;
}

interface Supervisor {
  id: number;
  full_name: string;
  agents: { id: number; full_name: string }[];
}

export function TeamSettings() {
  const t = useT();
  const [tab, setTab] = useState<Tab>("agent");
  const kpis = useApi<{ items: Kpi[] }>(tab === "team" ? null : `/team/kpis?role=${tab}`);

  return (
    <div className="animate-rise space-y-6">
      <PageHeader title={t("KPI va jamoa")} description={t("Rol bo'yicha reja. Menejer faqat o'z agentlarini ko'radi.")} />
      <div className="inline-flex flex-wrap rounded-2xl bg-ink-100/70 p-1" role="tablist" aria-label={t("Bo'limlar")}>
        {ROLES.map((role) => (
          <TabButton key={role} selected={tab === role} onClick={() => setTab(role)}>
            {t(ROLE_LABEL[role])}
          </TabButton>
        ))}
        <TabButton selected={tab === "team"} onClick={() => setTab("team")}>
          {t("Rahbarlar")}
        </TabButton>
      </div>

      {tab === "team" ? (
        <TeamPanel />
      ) : kpis.error ? (
        <ErrorState message={kpis.error} onRetry={kpis.reload} />
      ) : kpis.loading && !kpis.data ? (
        <Loading />
      ) : !kpis.data?.items.length ? (
        <Empty title={t("KPI yo'q")} />
      ) : (
        <div className="grid gap-4">
          {kpis.data.items.map((row) => (
            <KpiForm key={row.id} row={row} onDone={kpis.reload} />
          ))}
        </div>
      )}
    </div>
  );
}

function TabButton({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${selected ? "bg-white text-brand-700 shadow-soft" : "text-ink-600 hover:text-ink-900"}`}
    >
      {children}
    </button>
  );
}

function KpiForm({ row, onDone }: { row: Kpi; onDone: () => void }) {
  const t = useT();
  const [source, setSource] = useState(row.plan_source);
  const [active, setActive] = useState(row.active);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const label = METRIC[row.metric] ? t(METRIC[row.metric]) : row.metric;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const plan = (e.currentTarget.elements.namedItem("plan") as HTMLInputElement | null)?.value;
    setSaving(true);
    setError(undefined);
    try {
      await api(`/team/kpis/${row.id}`, { method: "PATCH", json: { plan, plan_source: source, active } });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="card grid gap-4 p-4 sm:grid-cols-[1fr_220px_180px_auto] sm:items-end">
      <div>
        <p className="font-semibold text-ink-900">{label}</p>
        <label className="mt-2 flex items-center gap-2 text-sm text-ink-600">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
          {t("Faol")}
        </label>
      </div>
      <Field label={t("Reja manbai")}>
        <Select value={source} onChange={(e) => setSource(e.target.value as Kpi["plan_source"])} aria-label={t("Reja manbai")}>
          <option value="monthly_plan">{t("Xodimning oylik rejasi")}</option>
          <option value="manual">{t("Qo'lda reja")}</option>
        </Select>
      </Field>
      <Field label={t("Reja")}>
        <Input name="plan" type="number" min={0} step="0.01" defaultValue={row.plan} required disabled={source !== "manual"} />
      </Field>
      <Button type="submit" disabled={saving}>
        {saving ? t("Saqlanmoqda…") : t("Saqlash")}
      </Button>
      {error && (
        <div className="sm:col-span-4">
          <Alert>{error}</Alert>
        </div>
      )}
    </form>
  );
}

function TeamPanel() {
  const t = useT();
  const managers = useApi<{ items: Supervisor[] }>("/team");
  const agents = useApi<{ items: Person[] }>("/users?role=agent");
  const [managerId, setManagerId] = useState<number | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const current = managers.data?.items.find((row) => row.id === managerId) ?? null;

  function choose(id: number) {
    const row = managers.data?.items.find((item) => item.id === id);
    setManagerId(id);
    setPicked(row?.agents.map((agent) => agent.id) ?? []);
    setError(undefined);
  }

  async function save() {
    if (!managerId) return;
    setSaving(true);
    setError(undefined);
    try {
      await api(`/team/${managerId}`, { method: "PUT", json: { agent_ids: picked } });
      managers.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (managers.error) return <ErrorState message={managers.error} onRetry={managers.reload} />;
  if (agents.error) return <ErrorState message={agents.error} onRetry={agents.reload} />;
  if ((managers.loading && !managers.data) || (agents.loading && !agents.data)) return <Loading />;
  if (!managers.data?.items.length) return <Empty title={t("Faol menejer yo'q")} />;

  const people = (agents.data?.items ?? []).filter((person) => person.active !== false);

  return (
    <section className="card space-y-4 p-4">
      <Field label={t("Menejer")}>
        <Select
          value={managerId ?? ""}
          onChange={(e) => {
            const id = Number(e.target.value);
            if (id) choose(id);
            else {
              setManagerId(null);
              setPicked([]);
            }
          }}
          aria-label={t("Menejer")}
        >
          <option value="">{t("Tanlang")}</option>
          {managers.data.items.map((row) => (
            <option key={row.id} value={row.id}>
              {row.full_name}
            </option>
          ))}
        </Select>
      </Field>
      {current && (
        <>
          <p className="text-xs text-ink-500">{t("Agent boshqa rahbarda bo'lsa, shu menejerga o'tadi.")}</p>
          {people.length === 0 ? (
            <Empty title={t("Hali agent yo'q")} />
          ) : (
            <ul className="max-h-80 divide-y divide-ink-100 overflow-y-auto rounded-xl ring-1 ring-ink-200">
              {people.map((person) => (
                <li key={person.id}>
                  <label className="flex items-center gap-3 px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={picked.includes(person.id)}
                      onChange={(e) => setPicked((prev) => (e.target.checked ? [...prev, person.id] : prev.filter((id) => id !== person.id)))}
                    />
                    <span className="font-medium text-ink-800">{person.full_name}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {error && <Alert>{error}</Alert>}
          <div className="flex justify-end">
            <Button type="button" onClick={save} disabled={saving}>
              {saving ? t("Saqlanmoqda…") : t("Saqlash")}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
