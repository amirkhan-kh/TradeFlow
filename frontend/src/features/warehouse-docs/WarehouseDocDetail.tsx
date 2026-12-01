"use client";

import { ArrowLeft, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { dayLabel, fmtDate } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { StatusBadge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Field, Input } from "@/shared/ui/Field";
import { PageHeader, Table } from "@/shared/ui/Page";
import { SearchSelect } from "@/shared/ui/SearchSelect";
import { Alert, ErrorState, Loading } from "@/shared/ui/States";

interface Line {
  id: number;
  product_id: number;
  product_name: string;
  sku: string;
  unit: string;
  qty: number;
  lot_code: string | null;
  expires_at: string | null;
}

interface Doc {
  id: number;
  number: string;
  type: "receipt" | "writeoff" | "adjustment" | "supplier_return";
  status: string;
  warehouse_name: string;
  supplier_name: string | null;
  note: string | null;
  created_at: string;
  lines: Line[];
}

export function WarehouseDocDetail({ id }: { id: number }) {
  const t = useT();
  const { data, error, loading, reload } = useApi<Doc>(`/warehouse-docs/${id}`);
  const [banner, setBanner] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function run(path: string, method: "POST" | "DELETE" | "PATCH", body?: Record<string, unknown>) {
    setBusy(true);
    setBanner(undefined);
    try {
      await api(path, { method, json: body });
      reload();
    } catch (e) {
      setBanner((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading && !data) return <Loading />;
  if (!data) return null;

  const draft = data.status === "draft";
  const typeLabel =
    data.type === "receipt"
      ? t("Kirim")
      : data.type === "writeoff"
        ? t("Chiqim")
        : data.type === "supplier_return"
          ? t("Yetkazuvchiga qaytarish")
          : t("Tuzatish");

  return (
    <div className="animate-rise">
      <Link href="/dashboard/warehouse-docs" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800">
        <ArrowLeft className="size-4" />
        {t("Ombor hujjatlari")}
      </Link>
      <PageHeader
        title={data.number}
        description={`${typeLabel} · ${data.warehouse_name}${data.supplier_name ? ` · ${data.supplier_name}` : ""} · ${fmtDate(data.created_at)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={data.status} />
            {draft && (
              <>
                <Button
                  disabled={busy || data.lines.length === 0}
                  onClick={() => {
                    if (confirm(t("Hujjatni tasdiqlaysizmi? Qoldiq o'zgaradi."))) {
                      run(`/warehouse-docs/${id}/confirm`, "POST", {});
                    }
                  }}
                >
                  {t("Tasdiqlash")}
                </Button>
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    if (confirm(t("Hujjatni bekor qilasizmi?"))) run(`/warehouse-docs/${id}/cancel`, "POST", {});
                  }}
                >
                  {t("Bekor qilish")}
                </Button>
              </>
            )}
          </div>
        }
      />
      {banner && (
        <div className="mb-4">
          <Alert>{banner}</Alert>
        </div>
      )}
      {data.note && <p className="mb-4 text-sm text-ink-600">{data.note}</p>}
      <div className="card">
        <div className="border-b border-ink-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-ink-800">{t("Qatorlar")}</h2>
        </div>
        {data.lines.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-ink-500">{t("Qator yo'q")}</p>
        ) : (
          <Table head={[t("Tovar"), "SKU", t("Miqdor"), ...(data.type === "receipt" ? [t("Partiya"), t("Muddat")] : []), ""]}>
            {data.lines.map((line) => (
              <tr key={line.id}>
                <td className="font-medium text-ink-900">{line.product_name}</td>
                <td className="text-ink-500">{line.sku}</td>
                <td className={`tabular-nums font-semibold ${line.qty < 0 ? "text-amber-700" : "text-ink-800"}`}>
                  {line.qty > 0 ? `+${line.qty}` : line.qty} {line.unit}
                </td>
                {data.type === "receipt" && (
                  <>
                    <td className="font-mono text-ink-700">{line.lot_code ?? "—"}</td>
                    <td className="text-ink-600">{line.expires_at ? dayLabel(line.expires_at) : "—"}</td>
                  </>
                )}
                <td className="text-right">
                  {draft && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      aria-label={t("O'chirish")}
                      onClick={() => run(`/warehouse-docs/${id}/lines/${line.id}`, "DELETE")}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
        {draft && <AddLine docId={id} type={data.type} disabled={busy} onAdded={reload} onError={setBanner} />}
      </div>
    </div>
  );
}

function AddLine({
  docId,
  type,
  disabled,
  onAdded,
  onError,
}: {
  docId: number;
  type: Doc["type"];
  disabled: boolean;
  onAdded: () => void;
  onError: (message: string) => void;
}) {
  const t = useT();
  const [product, setProduct] = useState<{ id: number; name: string; sku: string } | null>(null);
  const [qty, setQty] = useState("");
  const [lot, setLot] = useState("");
  const [expires, setExpires] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(qty);
    if (!product || !Number.isInteger(n) || n === 0 || (type !== "adjustment" && n < 1)) {
      onError(type === "adjustment" ? t("Tuzatish miqdori 0 bo'lmasligi kerak") : t("Kirim va chiqim miqdori musbat bo'lishi kerak"));
      return;
    }
    if (type === "receipt" && expires && !lot.trim()) {
      onError(t("Partiya kodi kerak"));
      return;
    }
    setSaving(true);
    try {
      await api(`/warehouse-docs/${docId}/lines`, {
        method: "POST",
        json: {
          product_id: product.id,
          qty: n,
          lot_code: type === "receipt" ? lot.trim() || undefined : undefined,
          expires_at: type === "receipt" ? expires || undefined : undefined,
        },
      });
      setProduct(null);
      setQty("");
      setLot("");
      setExpires("");
      onAdded();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 border-t border-ink-100 p-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
        <Field label={t("Tovar")}>
          <SearchSelect
            path="/products"
            params={{ active: "true" }}
            value={product}
            onChange={setProduct}
            display={(p) => `${p.name} (${p.sku})`}
            placeholder={t("Tanlang…")}
            aria-label={t("Tovar")}
          />
        </Field>
        <Field label={type === "adjustment" ? t("Miqdor (+ yoki −)") : t("Miqdor")}>
          <Input
            type="number"
            step={1}
            min={type === "adjustment" ? undefined : 1}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            required
            aria-label={t("Miqdor")}
          />
        </Field>
        <Button type="submit" disabled={disabled || saving || !product}>
          {t("Qator qo'shish")}
        </Button>
      </div>
      {type === "receipt" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("Partiya kodi")}>
            <Input value={lot} onChange={(e) => setLot(e.target.value)} maxLength={40} />
          </Field>
          <Field label={t("Muddat")}>
            <Input type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
          </Field>
        </div>
      )}
    </form>
  );
}
