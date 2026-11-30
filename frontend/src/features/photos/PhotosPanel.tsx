"use client";

import { Camera, ImageIcon } from "lucide-react";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { fmtDate } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { usePaged } from "@/shared/lib/usePaged";
import { Button } from "@/shared/ui/Button";
import { Field, Input, Select } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { SearchSelect } from "@/shared/ui/SearchSelect";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

interface PhotoRow {
  id: number;
  agent_name: string;
  client_name: string;
  category_name: string;
  caption: string | null;
  image_url: string;
  created_at: string;
  visit_id: number | null;
}

interface VisitRef {
  id: number;
  client_id: number;
  client_name: string;
  agent_id: number;
}

export function PhotosPanel({ date }: { date?: string }) {
  const t = useT();
  const list = usePaged<PhotoRow>("/photo-reports", "", { date });
  const [uploadOpen, setUploadOpen] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Agent yoki mijoz…")} />
        <Button onClick={() => setUploadOpen(true)}>
          <Camera className="size-4" /> {t("Foto yuklash")}
        </Button>
      </div>
      <div className="card">
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.items.length ? (
          <Empty title={t("Foto hisobot yo'q")} hint={t("Tashrifdan «Foto» yoki shu yerda yuklang")} />
        ) : (
          <>
            <Table head={[t("Rasm"), t("Mijoz"), t("Kategoriya"), t("Agent"), t("Sana"), t("Izoh")]}>
              {list.data.items.map((p) => (
                <tr key={p.id}>
                  <td>
                    {/* cookie auth: same-origin /api/v1 rewrite */}
                    <img
                      src={`/api/v1${p.image_url}`}
                      alt={p.category_name}
                      className="size-14 rounded-lg object-cover ring-1 ring-ink-200"
                    />
                  </td>
                  <td className="font-medium text-ink-900">{p.client_name}</td>
                  <td>
                    <span className="rounded-lg bg-ink-100 px-2 py-0.5 text-xs font-medium text-ink-700">{p.category_name}</span>
                  </td>
                  <td className="text-ink-600">{p.agent_name}</td>
                  <td className="whitespace-nowrap text-ink-500">{fmtDate(p.created_at, true)}</td>
                  <td className="max-w-[12rem] truncate text-ink-600">{p.caption ?? "—"}</td>
                </tr>
              ))}
            </Table>
            <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
          </>
        )}
      </div>

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title={t("Foto yuklash")}>
        {uploadOpen && (
          <PhotoUploadForm
            onDone={() => {
              setUploadOpen(false);
              list.reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

export function PhotoUploadForm({ visit, onDone }: { visit?: VisitRef; onDone: () => void }) {
  const t = useT();
  const cats = useApi<{ items: { id: number; name: string }[] }>("/catalogs/photo-report-categories?active=true&limit=100");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<string>();
  const [client, setClient] = useState<{ id: number; name: string; region: string } | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError(t("Faqat rasm fayli"));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setPreview(String(reader.result || ""));
    reader.readAsDataURL(file);
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!preview) {
      setError(t("Rasm majburiy"));
      return;
    }
    const clientId = visit?.client_id ?? client?.id;
    if (!clientId) {
      setError(t("Mijoz tanlang"));
      return;
    }
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSaving(true);
    setError(undefined);
    try {
      await api("/photo-reports", {
        method: "POST",
        json: {
          visit_id: visit?.id,
          client_id: clientId,
          category_id: Number(f.category_id),
          caption: f.caption || undefined,
          image_base64: preview,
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
      {visit ? (
        <p className="text-sm text-ink-600">
          <b>{visit.client_name}</b>
        </p>
      ) : (
        <Field label={t("Mijoz")}>
          <SearchSelect
            path="/clients"
            value={client}
            onChange={setClient}
            display={(c) => c.name}
            hint={(c) => c.region}
            placeholder={t("Mijoz qidiring…")}
            required
          />
        </Field>
      )}
      <Field label={t("Kategoriya")}>
        <Select name="category_id" required defaultValue="">
          <option value="" disabled>
            {t("Tanlang")}
          </option>
          {cats.data?.items.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t("Rasm")}>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="block w-full text-sm text-ink-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-800"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
      </Field>
      {preview && (
        <div className="flex items-center gap-3 rounded-xl bg-ink-50 p-3">
          <ImageIcon className="size-5 text-ink-400" />
          <img src={preview} alt="" className="h-20 rounded-lg object-cover ring-1 ring-ink-200" />
        </div>
      )}
      <Field label={t("Izoh")}>
        <Input name="caption" placeholder={t("Ixtiyoriy")} />
      </Field>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" disabled={saving}>
        {t("Rasmni yuklash")}
      </Button>
    </form>
  );
}

/** Standalone page wrapper (optional deep-link). */
export function PhotosView() {
  const t = useT();
  return (
    <div className="animate-rise">
      <PageHeader title={t("Foto hisobotlar")} description={t("Vitrina, POS va tashrif rasmlari")} />
      <PhotosPanel />
    </div>
  );
}
