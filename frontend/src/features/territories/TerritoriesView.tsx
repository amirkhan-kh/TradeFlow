"use client";

import { MapPinned, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { usePaged } from "@/shared/lib/usePaged";
import { Button } from "@/shared/ui/Button";
import { Field, Input } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { TerritorySelect, type TerritoryOption } from "@/shared/ui/SearchSelect";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

interface Territory {
  id: number;
  name: string;
  code: string | null;
  parent_id: number | null;
  parent_name: string | null;
  active: boolean;
  clients_count: number;
  users_count: number;
  created_at: string;
}

export function TerritoriesView() {
  const t = useT();
  const list = usePaged<Territory>("/territories");
  const [editing, setEditing] = useState<Partial<Territory> | null>(null);

  return (
    <div className="animate-rise">
      <PageHeader
        title={t("Hududlar")}
        description={t("Mijoz va agentlarni joylashtirish uchun hududlar katalogi")}
        actions={
          <>
            <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Nomi yoki kod…")} />
            <Button onClick={() => setEditing({ active: true })}>
              <Plus className="size-4" /> {t("Hudud qo'shish")}
            </Button>
          </>
        }
      />
      <div className="card">
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.items.length ? (
          <Empty title={t("Hudud topilmadi")} />
        ) : (
          <>
            <Table head={[t("Nomi"), t("Kod"), t("Ota hudud"), t("Mijozlar"), t("Xodimlar"), t("Holat"), ""]}>
              {list.data.items.map((row) => (
                <tr key={row.id}>
                  <td>
                    <span className="flex items-center gap-2 font-semibold text-ink-900">
                      <MapPinned className="size-4 text-brand-600" /> {row.name}
                    </span>
                  </td>
                  <td className="font-mono text-ink-600">{row.code ?? "—"}</td>
                  <td className="text-ink-600">{row.parent_name ?? "—"}</td>
                  <td className="tabular-nums text-ink-700">{row.clients_count}</td>
                  <td className="tabular-nums text-ink-700">{row.users_count}</td>
                  <td>
                    <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${row.active ? "bg-brand-100 text-brand-800" : "bg-ink-100 text-ink-500"}`}>
                      {row.active ? t("Faol") : t("Nofaol")}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      onClick={() => setEditing(row)}
                      className="rounded-lg p-2 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                      aria-label={t("Tahrirlash")}
                    >
                      <Pencil className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
            <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
          </>
        )}
      </div>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? t("Hududni tahrirlash") : t("Yangi hudud")}>
        {editing && (
          <TerritoryForm
            initial={editing}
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

function TerritoryForm({ initial, onDone }: { initial: Partial<Territory>; onDone: () => void }) {
  const t = useT();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [parent, setParent] = useState<TerritoryOption | null>(
    initial.parent_id ? { id: initial.parent_id, name: initial.parent_name ?? "", code: null, active: true } : null,
  );

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setSaving(true);
    try {
      await api(initial.id ? `/territories/${initial.id}` : "/territories", {
        method: initial.id ? "PATCH" : "POST",
        json: {
          name: f.name,
          code: f.code || null,
          parent_id: parent?.id ?? null,
          active: f.active === "on",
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
        <Input name="name" required defaultValue={initial.name} placeholder={t("Toshkent")} />
      </Field>
      <Field label={t("Kod")}>
        <Input name="code" defaultValue={initial.code ?? ""} placeholder="TSH" />
      </Field>
      <Field label={t("Ota hudud")}>
        <TerritorySelect
          params={{ active: "true" }}
          value={parent}
          onChange={setParent}
          placeholder={t("Ixtiyoriy")}
          aria-label={t("Ota hudud")}
        />
      </Field>
      <label className="flex items-center gap-2 text-sm font-medium text-ink-700">
        <input type="checkbox" name="active" defaultChecked={initial.active ?? true} className="size-4 accent-brand-600" /> {t("Faol")}
      </label>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" disabled={saving}>
        {t("Saqlash")}
      </Button>
    </form>
  );
}
