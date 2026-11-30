"use client";

import { Camera, Check, CircleCheck, ClipboardList, Plus, SkipForward, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { PhotoUploadForm, PhotosPanel } from "@/features/photos/PhotosPanel";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { api } from "@/shared/lib/api";
import { fmtDate } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { usePaged } from "@/shared/lib/usePaged";
import { StatusBadge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Field, Input, Select } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { Chips, KpiCard, PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { SearchSelect, TerritorySelect, type TerritoryOption } from "@/shared/ui/SearchSelect";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

interface Visit {
  id: number;
  agent_id: number;
  agent_name: string;
  client_id: number;
  client_name: string;
  region: string;
  territory_name: string | null;
  planned_at: string;
  status: string;
  outcome: string | null;
  refusal_reason_name: string | null;
  checkin_at: string | null;
  photo_count: number;
}

interface Me {
  user: { id: number; role: string; full_name: string };
}

interface ClientOption {
  id: number;
  name: string;
  region: string;
}

const STATUSES: { value: string; label: MsgKey }[] = [
  { value: "", label: "Barchasi" },
  { value: "planned", label: "Rejalashtirilgan" },
  { value: "done", label: "Bajarildi" },
  { value: "skipped", label: "O'tkazib yuborildi" },
  { value: "failed", label: "Muvaffaqiyatsiz" },
];

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function VisitsView() {
  const t = useT();
  const me = useApi<Me>("/auth/me");
  const role = me.data?.user.role;
  const isAgent = role === "agent";
  const canPlan = role === "admin" || role === "manager" || isAgent;

  const [date, setDate] = useState(todayIso);
  const [territory, setTerritory] = useState<TerritoryOption | null>(null);
  const [agentId, setAgentId] = useState("");
  const agents = useApi<{ items: { id: number; full_name: string }[] }>("/users?role=agent&status=active");

  const extra = useMemo(
    () => ({
      date,
      territory_id: territory ? String(territory.id) : undefined,
      agent_id: !isAgent && agentId ? agentId : undefined,
    }),
    [date, territory, agentId, isAgent],
  );

  const list = usePaged<Visit, { counts: Record<string, number> }>("/visits", "", extra);
  const [tab, setTab] = useState<"visits" | "photos">("visits");
  const [open, setOpen] = useState(false);
  const [actionFor, setActionFor] = useState<Visit | null>(null);
  const [photoFor, setPhotoFor] = useState<Visit | null>(null);
  const [error, setError] = useState<string>();

  const counts = list.data?.counts ?? {};
  const planned = counts.planned ?? 0;
  const done = counts.done ?? 0;
  const skipped = counts.skipped ?? 0;
  const failed = counts.failed ?? 0;
  const closed = done + skipped + failed;
  const successPct = closed ? Math.round((done / closed) * 100) : null;

  async function runAction(id: number, body: Record<string, unknown>) {
    setError(undefined);
    try {
      await api(`/visits/${id}`, { method: "PATCH", json: body });
      setActionFor(null);
      list.reload();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="animate-rise">
      <PageHeader
        title={t("Tashriflar")}
        description={t("Kunlik reja, check-in va natija")}
        actions={
          canPlan ? (
            <Button onClick={() => setOpen(true)}>
              <Plus className="size-4" /> {t("Reja qo'shish")}
            </Button>
          ) : undefined
        }
      />

      <div className="mb-4">
        <Chips
          options={[
            { value: "visits", label: t("Tashriflar") },
            { value: "photos", label: t("Fotolar") },
          ]}
          value={tab}
          onChange={(v) => setTab(v as "visits" | "photos")}
        />
      </div>

      {tab === "photos" ? (
        <PhotosPanel date={date} />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <KpiCard label={t("Reja")} value={planned} icon={ClipboardList} tone="navy" />
            <KpiCard label={t("Bajarildi")} value={done} icon={CircleCheck} />
            <KpiCard label={t("O'tkazib yuborildi")} value={skipped + failed} icon={SkipForward} tone="amber" />
            <KpiCard label={t("Muvaffaqiyat")} value={successPct != null ? `${successPct}%` : "—"} icon={Check} />
          </div>

          {error && (
            <div className="mb-4">
              <Alert>{error}</Alert>
            </div>
          )}

          <div className="card">
            <div className="flex flex-col gap-3 border-b border-ink-100 p-4">
              <Chips options={STATUSES.map((s) => ({ ...s, label: t(s.label) }))} value={list.status} onChange={list.setStatus} counts={list.data?.counts} />
              <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
                <Input
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    list.setPage(1);
                  }}
                  aria-label={t("Sana")}
                  className="w-full lg:w-44"
                />
                {!isAgent && (
                  <Select
                    value={agentId}
                    onChange={(e) => {
                      setAgentId(e.target.value);
                      list.setPage(1);
                    }}
                    aria-label={t("Agent")}
                    className="w-full lg:w-56"
                  >
                    <option value="">{t("Barcha agentlar")}</option>
                    {agents.data?.items.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.full_name}
                      </option>
                    ))}
                  </Select>
                )}
                <div className="w-full lg:w-52">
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
                <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Agent yoki mijoz…")} />
              </div>
            </div>

            {list.error ? (
              <ErrorState message={list.error} onRetry={list.reload} />
            ) : list.loading && !list.data ? (
              <Loading />
            ) : !list.data?.items.length ? (
              <Empty title={t("Bugun tashrif yo'q")} hint={t("Reja qo'shing yoki sanani o'zgartiring")} />
            ) : (
              <>
                <Table head={[t("Agent"), t("Mijoz"), t("Sana"), t("Holat"), t("Natija"), t("Amal")]}>
                  {list.data.items.map((v) => {
                    const canAct = isAgent ? v.agent_id === me.data?.user.id : canPlan;
                    return (
                      <tr key={v.id}>
                        <td className="font-medium text-ink-900">{v.agent_name}</td>
                        <td>
                          <p className="font-medium text-ink-900">{v.client_name}</p>
                          <p className="text-xs text-ink-500">{v.territory_name ?? v.region}</p>
                        </td>
                        <td className="whitespace-nowrap text-ink-600">
                          {fmtDate(v.planned_at)}
                          {v.checkin_at && (
                            <p className="text-xs text-ink-400">
                              {t("Check-in")}: {fmtDate(v.checkin_at, true)}
                            </p>
                          )}
                        </td>
                        <td>
                          <StatusBadge status={v.status} />
                          {v.photo_count > 0 && (
                            <span className="mt-1 block text-[11px] font-semibold text-brand-700">
                              {t("{n} foto", { n: v.photo_count })}
                            </span>
                          )}
                        </td>
                        <td className="max-w-[14rem] truncate text-ink-600">{v.outcome ?? v.refusal_reason_name ?? "—"}</td>
                        <td>
                          <div className="flex flex-wrap gap-1">
                            {v.status === "planned" && canAct && (
                              <>
                                <Button variant="secondary" className="!px-2 !py-1 text-xs" onClick={() => runAction(v.id, { action: "checkin" })}>
                                  Check-in
                                </Button>
                                <Button variant="secondary" className="!px-2 !py-1 text-xs" onClick={() => setActionFor(v)}>
                                  {t("Yakunlash")}
                                </Button>
                              </>
                            )}
                            {canAct && (
                              <Button variant="secondary" className="!px-2 !py-1 text-xs" onClick={() => setPhotoFor(v)}>
                                <Camera className="size-3" /> {t("Foto")}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </Table>
                <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
              </>
            )}
          </div>
        </>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={t("Reja qo'shish")} wide>
        {open && (
          <PlanForm
            isAgent={!!isAgent}
            selfId={me.data?.user.id}
            agents={agents.data?.items ?? []}
            defaultDate={date}
            onDone={() => {
              setOpen(false);
              list.reload();
            }}
          />
        )}
      </Modal>

      <Modal open={!!actionFor} onClose={() => setActionFor(null)} title={t("Tashrifni yakunlash")}>
        {actionFor && (
          <FinishForm
            visit={actionFor}
            onDone={() => {
              setActionFor(null);
              list.reload();
            }}
          />
        )}
      </Modal>

      <Modal open={!!photoFor} onClose={() => setPhotoFor(null)} title={t("Foto yuklash")}>
        {photoFor && (
          <PhotoUploadForm
            visit={{
              id: photoFor.id,
              client_id: photoFor.client_id,
              client_name: photoFor.client_name,
              agent_id: photoFor.agent_id,
            }}
            onDone={() => {
              setPhotoFor(null);
              list.reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function PlanForm({
  isAgent,
  selfId,
  agents,
  defaultDate,
  onDone,
}: {
  isAgent: boolean;
  selfId?: number;
  agents: { id: number; full_name: string }[];
  defaultDate: string;
  onDone: () => void;
}) {
  const t = useT();
  const [agentId, setAgentId] = useState(isAgent && selfId ? String(selfId) : "");
  const [plannedAt, setPlannedAt] = useState(defaultDate);
  const [picked, setPicked] = useState<ClientOption[]>([]);
  const [client, setClient] = useState<ClientOption | null>(null);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  function addClient(c: ClientOption | null) {
    if (!c) return;
    setPicked((prev) => (prev.some((x) => x.id === c.id) ? prev : [...prev, c]));
    setClient(null);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!agentId) {
      setError(t("Agent tanlang"));
      return;
    }
    if (!picked.length) {
      setError(t("Kamida bitta mijoz tanlang"));
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      await api("/visits", {
        method: "POST",
        json: { agent_id: Number(agentId), planned_at: plannedAt, client_ids: picked.map((c) => c.id) },
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      {!isAgent && (
        <Field label={t("Agent")}>
          <Select required value={agentId} onChange={(e) => setAgentId(e.target.value)}>
            <option value="">{t("Tanlang")}</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.full_name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label={t("Sana")}>
        <Input type="date" required value={plannedAt} onChange={(e) => setPlannedAt(e.target.value)} />
      </Field>
      <Field label={t("Mijozlar")}>
        <SearchSelect<ClientOption>
          path="/clients"
          value={client}
          onChange={addClient}
          display={(c) => c.name}
          hint={(c) => c.region}
          placeholder={t("Mijoz qidiring…")}
        />
        {!!picked.length && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {picked.map((c) => (
              <li key={c.id} className="flex items-center gap-1 rounded-lg bg-ink-100 px-2 py-1 text-xs font-medium text-ink-800">
                {c.name}
                <button type="button" className="text-ink-400 hover:text-red-600" onClick={() => setPicked((p) => p.filter((x) => x.id !== c.id))} aria-label={t("O'chirish")}>
                  <XCircle className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Field>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" disabled={saving}>
        {t("Saqlash")}
      </Button>
    </form>
  );
}

function FinishForm({ visit, onDone }: { visit: Visit; onDone: () => void }) {
  const t = useT();
  const reasons = useApi<{ items: { id: number; name: string }[] }>("/catalogs/refusal-reasons?active=true&kind=visit&limit=100");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function submit(action: "complete" | "skip" | "fail", e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSaving(true);
    setError(undefined);
    try {
      await api(`/visits/${visit.id}`, {
        method: "PATCH",
        json: {
          action,
          outcome: f.outcome || undefined,
          refusal_reason_id: f.refusal_reason_id || null,
        },
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const action = (submitter?.value as "complete" | "skip" | "fail") || "complete";
        void submit(action, e);
      }}
    >
      <p className="text-sm text-ink-600">
        <b>{visit.client_name}</b> · {visit.agent_name}
      </p>
      <Field label={t("Natija / izoh")}>
        <Input name="outcome" placeholder={t("Ixtiyoriy")} />
      </Field>
      <Field label={t("Rad sababi")}>
        <Select name="refusal_reason_id" defaultValue="">
          <option value="">{t("Tanlang")}</option>
          {reasons.data?.items.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </Select>
      </Field>
      {error && <Alert>{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="action" value="complete" disabled={saving}>
          {t("Bajarildi")}
        </Button>
        <Button type="submit" name="action" value="skip" variant="secondary" disabled={saving}>
          {t("O'tkazib yuborildi")}
        </Button>
        <Button type="submit" name="action" value="fail" variant="secondary" disabled={saving}>
          {t("Muvaffaqiyatsiz")}
        </Button>
      </div>
    </form>
  );
}
