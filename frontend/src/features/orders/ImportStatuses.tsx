"use client";

import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { STATUS } from "@/shared/lib/status";
import { StatusBadge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Field, Textarea } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { Table } from "@/shared/ui/Page";
import { Alert } from "@/shared/ui/States";

interface ImportRow {
  line: number;
  number: string;
  status: string;
  current: string | null;
  ok: boolean;
  error: string | null;
}

interface Preview {
  rows: ImportRow[];
  ready: number;
  failed: number;
  committed: boolean;
}

function StatusCell({ status }: { status: string | null }) {
  if (!status) return <>—</>;
  if (STATUS[status]) return <StatusBadge status={status} />;
  return <span className="font-mono text-xs">{status}</span>;
}

export function ImportStatuses({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const t = useT();
  const [csv, setCsv] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function setText(next: string) {
    setCsv(next);
    setPreview(null);
    setError("");
  }

  async function run(commit: boolean) {
    setBusy(true);
    setError("");
    try {
      const result = await api<Preview>("/orders/import", { method: "POST", json: { csv, commit } });
      setPreview(result);
      if (commit) onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Xato"));
    } finally {
      setBusy(false);
    }
  }

  const canWrite = !!preview && preview.failed === 0 && preview.ready > 0 && !busy;

  return (
    <Modal open onClose={onClose} title={t("Status import")} description={t("Raqam va yangi holat. Avval tekshiring, keyin yozing.")} wide>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (canWrite) void run(true);
        }}
      >
        <Field label={t("CSV fayl")}>
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            className="block w-full text-sm text-ink-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-brand-800"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void file.text().then(setText);
            }}
          />
        </Field>
        <Field label={t("CSV matn")}>
          <Textarea value={csv} onChange={(e) => setText(e.target.value)} spellCheck={false} />
          <span className="mt-1 block text-xs text-ink-500">{t("Holat: confirmed, shipped, delivered, cancelled, returned")}</span>
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" disabled={busy || !csv.trim()} onClick={() => void run(false)}>
            {t("CSV ni tekshirish")}
          </Button>
          <Button type="submit" disabled={!canWrite}>
            {t("Importni yozish")}
          </Button>
        </div>
        {preview && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-ink-600">{t("{ready} tayyor, {failed} xato", { ready: preview.ready, failed: preview.failed })}</p>
            <div className="overflow-hidden rounded-xl border border-ink-100">
              <Table head={[t("Qator"), t("Raqam"), t("Hozirgi holat"), t("Yangi holat"), t("Natija")]}>
                {preview.rows.map((row) => (
                  <tr key={row.line}>
                    <td className="text-ink-500">{row.line}</td>
                    <td className="font-mono text-xs">{row.number || "—"}</td>
                    <td>
                      <StatusCell status={row.current} />
                    </td>
                    <td>
                      <StatusCell status={row.status} />
                    </td>
                    <td className={row.ok ? "text-green-700" : "text-red-700"}>{row.ok ? t("Tayyor") : row.error}</td>
                  </tr>
                ))}
              </Table>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
