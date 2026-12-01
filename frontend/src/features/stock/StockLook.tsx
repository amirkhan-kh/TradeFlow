"use client";

import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { dayLabel, fmtNum } from "@/shared/lib/format";
import { usePaged } from "@/shared/lib/usePaged";
import { Field, Input } from "@/shared/ui/Field";
import { Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { Empty, ErrorState, Loading } from "@/shared/ui/States";

interface LotRow {
  id: number;
  lot_code: string;
  expires_at: string | null;
  qty: number;
  product_name: string;
  sku: string;
  warehouse_name: string;
}

interface AsOfRow {
  warehouse_id: number;
  product_id: number;
  quantity: number;
  product_name: string;
  sku: string;
  warehouse_name: string;
}

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function expiryClass(iso: string | null) {
  if (!iso) return "text-ink-400";
  const day = iso.slice(0, 10);
  const now = today();
  if (day < now) return "font-semibold text-red-700";
  const soon = new Date();
  soon.setDate(soon.getDate() + 30);
  const limit = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, "0")}-${String(soon.getDate()).padStart(2, "0")}`;
  if (day <= limit) return "font-semibold text-amber-700";
  return "text-ink-700";
}

export function LotsPanel({ warehouseId }: { warehouseId?: string }) {
  const t = useT();
  const list = usePaged<LotRow>("/stock/lots", "", { warehouse_id: warehouseId });

  return (
    <>
      <div className="flex justify-end border-b border-ink-100 px-4 py-3">
        <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Tovar yoki SKU…")} />
      </div>
      {list.error ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : list.loading && !list.data ? (
        <Loading />
      ) : !list.data?.items.length ? (
        <Empty title={t("Partiya yo'q")} />
      ) : (
        <>
          <Table head={[t("Tovar"), t("Ombor"), t("Partiya kodi"), t("Muddat"), t("Miqdor")]}>
            {list.data.items.map((lot) => (
              <tr key={lot.id}>
                <td>
                  <p className="font-semibold text-ink-900">{lot.product_name}</p>
                  <p className="text-xs text-ink-400">{lot.sku}</p>
                </td>
                <td className="text-ink-600">{lot.warehouse_name}</td>
                <td className="font-mono text-ink-800">{lot.lot_code}</td>
                <td className={expiryClass(lot.expires_at)}>{lot.expires_at ? dayLabel(lot.expires_at) : "—"}</td>
                <td className="font-bold tabular-nums">{fmtNum(lot.qty)}</td>
              </tr>
            ))}
          </Table>
          <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
        </>
      )}
    </>
  );
}

export function AsOfPanel({ warehouseId }: { warehouseId?: string }) {
  const t = useT();
  const [date, setDate] = useState(today);
  const list = usePaged<AsOfRow>("/stock/as-of", "", { warehouse_id: warehouseId, date });

  return (
    <>
      <div className="flex flex-col gap-3 border-b border-ink-100 px-4 py-3 sm:flex-row sm:items-end sm:justify-between">
        <Field label={t("Qoldiq sana bo'yicha")} className="sm:w-52">
          <Input
            type="date"
            value={date}
            required
            onChange={(e) => {
              if (e.target.value) {
                setDate(e.target.value);
                list.setPage(1);
              }
            }}
          />
        </Field>
        <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Tovar yoki SKU…")} />
      </div>
      {list.error ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : list.loading && !list.data ? (
        <Loading />
      ) : !list.data?.items.length ? (
        <Empty title={t("Bu sanada qoldiq yo'q")} />
      ) : (
        <>
          <Table head={[t("Tovar"), t("Ombor"), t("Miqdor")]}>
            {list.data.items.map((row) => (
              <tr key={`${row.warehouse_id}-${row.product_id}`}>
                <td>
                  <p className="font-semibold text-ink-900">{row.product_name}</p>
                  <p className="text-xs text-ink-400">{row.sku}</p>
                </td>
                <td className="text-ink-600">{row.warehouse_name}</td>
                <td className="font-bold tabular-nums">{fmtNum(row.quantity)}</td>
              </tr>
            ))}
          </Table>
          <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
        </>
      )}
    </>
  );
}
