"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { api } from "@/shared/lib/api";
import { fmtDate } from "@/shared/lib/format";
import { usePaged } from "@/shared/lib/usePaged";
import { StatusBadge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Field, Textarea } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { Chips, PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { SearchSelect, WarehouseSelect, type WarehouseOption } from "@/shared/ui/SearchSelect";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

interface Doc {
  id: number;
  number: string;
  type: string;
  status: string;
  warehouse_name: string;
  supplier_name: string | null;
  note: string | null;
  line_count: number;
  created_at: string;
}

const TYPES: { value: string; label: MsgKey }[] = [
  { value: "receipt", label: "Kirim" },
  { value: "writeoff", label: "Chiqim" },
  { value: "adjustment", label: "Tuzatish" },
  { value: "supplier_return", label: "Yetkazuvchiga qaytarish" },
];

const STATUSES: { value: string; label: MsgKey }[] = [
  { value: "", label: "Barchasi" },
  { value: "draft", label: "Qoralama" },
  { value: "confirmed", label: "Tasdiqlangan" },
  { value: "cancelled", label: "Bekor qilingan" },
];

export function WarehouseDocsView() {
  const t = useT();
  const [type, setType] = useState("receipt");
  const [createType, setCreateType] = useState<string | null>(null);
  const list = usePaged<Doc>("/warehouse-docs", "", { type });

  return (
    <div className="animate-rise">
      <PageHeader
        title={t("Ombor hujjatlari")}
        description={t("Kirim, chiqim, tuzatish va yetkazuvchiga qaytarish. Tasdiqlangach qoldiq harakati yoziladi.")}
        actions={
          <>
            <Button variant="secondary" onClick={() => setCreateType("supplier_return")}>
              {t("Yetkazuvchiga qaytarish")}
            </Button>
            <Button onClick={() => setCreateType(type)}>
              <Plus className="size-4" />
              {t("Hujjat yaratish")}
            </Button>
          </>
        }
      />
      <div className="card">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <Chips
            options={TYPES.map((item) => ({ value: item.value, label: t(item.label) }))}
            value={type}
            onChange={(value) => {
              setType(value);
              list.setPage(1);
            }}
          />
          <Chips
            options={STATUSES.map((item) => ({ value: item.value, label: t(item.label) }))}
            value={list.status}
            onChange={list.setStatus}
          />
          <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Raqam yoki ombor…")} />
        </div>
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.items.length ? (
          <Empty title={t("Hujjat yo'q")} hint={t("Hujjat yaratish")} />
        ) : (
          <>
            <Table head={[t("Raqam"), t("Ombor"), t("Qatorlar"), t("Holat"), t("Sana")]}>
              {list.data.items.map((doc) => (
                <tr key={doc.id}>
                  <td>
                    <Link href={`/dashboard/warehouse-docs/${doc.id}`} className="font-semibold text-brand-700 hover:underline">
                      {doc.number}
                    </Link>
                    {doc.note && <p className="text-xs text-ink-500">{doc.note}</p>}
                  </td>
                  <td className="text-ink-700">
                    {doc.warehouse_name}
                    {doc.supplier_name && <p className="text-xs text-ink-500">{doc.supplier_name}</p>}
                  </td>
                  <td className="tabular-nums text-ink-600">{t("{n} qator", { n: doc.line_count })}</td>
                  <td>
                    <StatusBadge status={doc.status} />
                  </td>
                  <td className="whitespace-nowrap text-ink-500">{fmtDate(doc.created_at)}</td>
                </tr>
              ))}
            </Table>
            <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
          </>
        )}
      </div>
      <CreateDocModal
        open={createType !== null}
        type={createType ?? "receipt"}
        onClose={() => setCreateType(null)}
      />
    </div>
  );
}

function CreateDocModal({ open, type, onClose }: { open: boolean; type: string; onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const needsSupplier = type === "receipt" || type === "supplier_return";
  const [warehouse, setWarehouse] = useState<WarehouseOption | null>(null);
  const [supplier, setSupplier] = useState<{ id: number; name: string } | null>(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!warehouse) {
      setErr(t("Ombor tanlang"));
      return;
    }
    if (type === "supplier_return" && !supplier) {
      setErr(t("Yetkazuvchi tanlang"));
      return;
    }
    setSaving(true);
    setErr(undefined);
    try {
      const doc = await api<{ id: number }>("/warehouse-docs", {
        method: "POST",
        json: {
          type,
          warehouse_id: warehouse.id,
          supplier_id: needsSupplier ? supplier?.id : undefined,
          note: note.trim() || undefined,
        },
      });
      setNote("");
      setWarehouse(null);
      setSupplier(null);
      setErr(undefined);
      onClose();
      router.push(`/dashboard/warehouse-docs/${doc.id}`);
    } catch (e2) {
      setErr((e2 as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        setSupplier(null);
        setErr(undefined);
        onClose();
      }}
      title={type === "supplier_return" ? t("Yetkazuvchiga qaytarish") : t("Hujjat yaratish")}
    >
      <form onSubmit={submit} className="space-y-3">
        {err && <Alert>{err}</Alert>}
        <Field label={t("Ombor")}>
          <WarehouseSelect params={{ active: "true" }} required value={warehouse} onChange={setWarehouse} />
        </Field>
        {needsSupplier && (
          <Field label={t("Yetkazuvchi")}>
            <SearchSelect
              path="/suppliers"
              params={{ active: "true" }}
              value={supplier}
              onChange={setSupplier}
              display={(row) => row.name}
              required={type === "supplier_return"}
              placeholder={t("Tanlang…")}
              aria-label={t("Yetkazuvchi")}
            />
          </Field>
        )}
        <Field label={t("Izoh")}>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setSupplier(null);
              setErr(undefined);
              onClose();
            }}
          >
            {t("Bekor qilish")}
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "…" : t("Yaratish")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
