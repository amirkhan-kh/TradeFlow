"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { dayLabel } from "@/shared/lib/format";
import { usePaged } from "@/shared/lib/usePaged";
import { Button } from "@/shared/ui/Button";
import { Field, Input, Textarea } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { Chips, PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { SearchSelect } from "@/shared/ui/SearchSelect";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

type TaskStatus = "open" | "done" | "cancelled";

interface Task {
  id: number;
  title: string;
  body: string | null;
  assignee_id: number;
  assignee_name: string;
  client_id: number | null;
  client_name: string | null;
  due_on: string | null;
  status: TaskStatus;
}

interface Person {
  id: number;
  full_name: string;
  role: string;
}

interface Client {
  id: number;
  name: string;
}

const STATUS_KEY: Record<TaskStatus, "Ochiq" | "Bajarildi" | "Bekor qilingan"> = {
  open: "Ochiq",
  done: "Bajarildi",
  cancelled: "Bekor qilingan",
};

export function TeamTasks() {
  const t = useT();
  const list = usePaged<Task>("/team-tasks");
  const [editing, setEditing] = useState<Task | "new" | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string>();

  async function setStatus(row: Task, status: TaskStatus) {
    setBusy(row.id);
    setError(undefined);
    try {
      await api(`/team-tasks/${row.id}/status`, { method: "PATCH", json: { status } });
      list.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <PageHeader title={t("Jamoa vazifalari")} description={t("Xodimga vazifa. Ombor va qarzga tegmaydi.")} />
      <div className="card">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Qidirish…")} />
            <Chips
              options={[
                { value: "", label: t("Barchasi") },
                { value: "open", label: t("Ochiq") },
                { value: "done", label: t("Bajarildi") },
                { value: "cancelled", label: t("Bekor qilingan") },
              ]}
              value={list.status}
              onChange={list.setStatus}
            />
          </div>
          <Button onClick={() => setEditing("new")}>
            <Plus className="size-4" /> {t("Qo'shish")}
          </Button>
        </div>
        {error && (
          <div className="px-4 pt-4">
            <Alert>{error}</Alert>
          </div>
        )}
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.items.length ? (
          <Empty title={t("Yozuv topilmadi")} />
        ) : (
          <>
            <Table head={[t("Nomi"), t("Ijrochi"), t("Mijoz"), t("Bajarish muddati"), t("Holat"), ""]}>
              {list.data.items.map((row) => (
                <tr key={row.id}>
                  <td className="font-semibold text-ink-900">{row.title}</td>
                  <td className="text-ink-700">{row.assignee_name}</td>
                  <td className="text-ink-700">{row.client_name ?? "—"}</td>
                  <td className="text-ink-700">{row.due_on ? dayLabel(row.due_on) : "—"}</td>
                  <td>
                    <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${row.status === "cancelled" ? "bg-ink-100 text-ink-500" : "bg-brand-100 text-brand-800"}`}>
                      {t(STATUS_KEY[row.status])}
                    </span>
                  </td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      {row.status !== "done" && (
                        <button type="button" disabled={busy === row.id} onClick={() => setStatus(row, row.status === "cancelled" ? "open" : "done")} className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50 disabled:opacity-50">
                          {row.status === "cancelled" ? t("Qayta ochish") : t("Bajarildi")}
                        </button>
                      )}
                      {row.status === "done" && (
                        <button type="button" disabled={busy === row.id} onClick={() => setStatus(row, "open")} className="rounded-lg px-2 py-1 text-xs font-semibold text-ink-600 hover:bg-ink-100 disabled:opacity-50">
                          {t("Qayta ochish")}
                        </button>
                      )}
                      {row.status === "open" && (
                        <button type="button" disabled={busy === row.id} onClick={() => setStatus(row, "cancelled")} className="rounded-lg px-2 py-1 text-xs font-semibold text-ink-500 hover:bg-ink-100 disabled:opacity-50">
                          {t("Bekor qilish")}
                        </button>
                      )}
                      <button type="button" onClick={() => setEditing(row)} className="rounded-lg p-2 text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label={t("Tahrirlash")}>
                        <Pencil className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
            <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
          </>
        )}
      </div>
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing && editing !== "new" ? t("Tahrirlash") : t("Yangi vazifa")}>
        {editing && (
          <TaskForm
            initial={editing === "new" ? null : editing}
            onDone={() => {
              setEditing(null);
              list.reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function TaskForm({ initial, onDone }: { initial: Task | null; onDone: () => void }) {
  const t = useT();
  const [assignee, setAssignee] = useState<Person | null>(initial ? { id: initial.assignee_id, full_name: initial.assignee_name, role: "" } : null);
  const [client, setClient] = useState<Client | null>(initial?.client_id ? { id: initial.client_id, name: initial.client_name ?? "" } : null);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!assignee) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSaving(true);
    setError(undefined);
    try {
      await api(initial ? `/team-tasks/${initial.id}` : "/team-tasks", {
        method: initial ? "PATCH" : "POST",
        json: {
          title: f.title,
          body: f.body,
          assignee_id: assignee.id,
          client_id: client?.id ?? null,
          due_on: f.due_on,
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
      <Field label={t("Nomi")}>
        <Input name="title" required minLength={2} maxLength={160} defaultValue={initial?.title} />
      </Field>
      <Field label={t("Vazifa matni")}>
        <Textarea name="body" maxLength={1000} defaultValue={initial?.body ?? ""} />
      </Field>
      <Field label={t("Ijrochi")}>
        <SearchSelect
          path="/users"
          value={assignee}
          onChange={setAssignee}
          display={(item) => item.full_name}
          hint={(item) => item.role}
          required
          aria-label={t("Ijrochi")}
        />
      </Field>
      <Field label={t("Mijoz")}>
        <SearchSelect path="/clients" value={client} onChange={setClient} display={(item) => item.name} aria-label={t("Mijoz")} placeholder={t("Mijoz qidiring…")} />
      </Field>
      <Field label={t("Bajarish muddati")}>
        <Input name="due_on" type="date" defaultValue={initial?.due_on ?? ""} />
      </Field>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" disabled={saving}>
        {t("Saqlash")}
      </Button>
    </form>
  );
}
