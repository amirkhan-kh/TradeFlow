"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { activeLang } from "@/shared/i18n/active";
import { useT } from "@/shared/i18n/I18nProvider";
import { qs } from "@/shared/lib/api";
import { fmtMoney, fmtNum } from "@/shared/lib/format";
import { usePaged } from "@/shared/lib/usePaged";
import { Button } from "@/shared/ui/Button";
import { Field, Input } from "@/shared/ui/Field";
import { Chips, PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { WarehouseSelect, type WarehouseOption } from "@/shared/ui/SearchSelect";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";
import { ProfitReport } from "./ProfitReport";
import { ReportLinks } from "./ReportLinks";

interface MaterialRow {
  warehouse_id: number;
  product_id: number;
  product_name: string;
  sku: string;
  warehouse_name: string;
  qty_in: number;
  qty_out: number;
  qty_transfer_in: number;
  qty_transfer_out: number;
  qty_adjust: number;
  net: number;
}

interface MaterialTotals {
  qty_in: number;
  qty_out: number;
  qty_transfer_in: number;
  qty_transfer_out: number;
  qty_adjust: number;
  net: number;
}

interface ValueRow {
  warehouse_id: number;
  product_id: number;
  product_name: string;
  sku: string;
  warehouse_name: string;
  quantity: number;
  cost: string;
  value: string;
}

interface ValueTotals {
  quantity: number;
  value: string;
}

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function monthStart() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

async function downloadCsv(path: string, filename: string) {
  const headers = new Headers();
  headers.set("x-lang", activeLang());
  const res = await fetch(`/api/v1${path}`, { credentials: "include", headers });
  if (res.status === 401) {
    window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
    return;
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || "");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function WarehouseReports() {
  const t = useT();
  const [tab, setTab] = useState<"material" | "value" | "profit">("material");
  const [warehouse, setWarehouse] = useState<WarehouseOption | null>(null);
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [csvError, setCsvError] = useState("");
  const [csvBusy, setCsvBusy] = useState(false);
  const warehouseId = warehouse ? String(warehouse.id) : undefined;

  const material = usePaged<MaterialRow, { totals: MaterialTotals }>("/stock/reports/material", "", {
    warehouse_id: warehouseId,
    from,
    to,
  });
  const value = usePaged<ValueRow, { totals: ValueTotals }>("/stock/reports/value", "", {
    warehouse_id: warehouseId,
  });
  const list = tab === "material" ? material : value;

  async function exportCsv() {
    setCsvError("");
    setCsvBusy(true);
    try {
      if (tab === "material") {
        const path = `/stock/reports/material${qs({ format: "csv", from, to, warehouse_id: warehouseId, q: material.q || undefined })}`;
        await downloadCsv(path, `material-${from}-${to}.csv`);
      } else {
        const path = `/stock/reports/value${qs({ format: "csv", warehouse_id: warehouseId, q: value.q || undefined })}`;
        await downloadCsv(path, "stock-value.csv");
      }
    } catch (err) {
      setCsvError(err instanceof Error && err.message ? err.message : t("CSV yuklanmadi"));
    } finally {
      setCsvBusy(false);
    }
  }

  return (
    <div className="animate-rise">
      <ReportLinks current="/dashboard/reports" />
      <PageHeader
        title={t(tab === "profit" ? "Foyda va zarar" : "Ombor hisobotlari")}
        description={t(
          tab === "profit"
            ? "Sotuv − tannarx − xarajat. Kassa: mijoz to'lovi, xarajat va yetkazuvchi to'lovi."
            : "Davr ichidagi kirim, chiqim, ko'chirish va tuzatish. Qoldiq qiymati tannarx bo'yicha.",
        )}
        actions={
          tab === "profit" ? undefined : (
            <Button onClick={exportCsv} disabled={csvBusy}>
              <Download className="size-4" /> {t("CSV yuklash")}
            </Button>
          )
        }
      />
      <div className="card">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <Chips
              options={[
                { value: "material", label: t("Material harakat") },
                { value: "value", label: t("Qoldiq qiymati") },
                { value: "profit", label: t("Foyda") },
              ]}
              value={tab}
              onChange={(next) => {
                setTab(next);
                setCsvError("");
              }}
            />
            {tab !== "profit" && (
            <div className="lg:w-56">
              <WarehouseSelect
                aria-label={t("Ombor")}
                placeholder={t("Barcha omborlar")}
                value={warehouse}
                onChange={(next) => {
                  setWarehouse(next);
                  material.setPage(1);
                  value.setPage(1);
                }}
              />
            </div>
            )}
            {(tab === "material" || tab === "profit") && (
              <>
                <Field label={t("Dan")} className="sm:w-44">
                  <Input
                    type="date"
                    value={from}
                    required
                    onChange={(e) => {
                      if (!e.target.value) return;
                      setFrom(e.target.value);
                      material.setPage(1);
                    }}
                  />
                </Field>
                <Field label={t("Gacha")} className="sm:w-44">
                  <Input
                    type="date"
                    value={to}
                    required
                    onChange={(e) => {
                      if (!e.target.value) return;
                      setTo(e.target.value);
                      material.setPage(1);
                    }}
                  />
                </Field>
              </>
            )}
            {tab !== "profit" && (
            <div className="lg:ml-auto">
              <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Tovar yoki SKU…")} />
            </div>
            )}
          </div>
          {csvError && <Alert>{csvError}</Alert>}
        </div>
        {tab === "profit" ? (
          <ProfitReport from={from} to={to} />
        ) : tab === "material" ? (
          <MaterialTable list={material} />
        ) : (
          <ValueTable list={value} />
        )}
      </div>
    </div>
  );
}

function MaterialTable({ list }: { list: ReturnType<typeof usePaged<MaterialRow, { totals: MaterialTotals }>> }) {
  const t = useT();
  if (list.error) return <ErrorState message={list.error} onRetry={list.reload} />;
  if (list.loading && !list.data) return <Loading />;
  const totals = list.data?.totals;
  return (
    <>
      {totals && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 border-b border-ink-100 px-5 py-3 text-sm text-ink-600">
          <span>
            {t("Kirim")} <b className="tabular-nums text-ink-900">{fmtNum(totals.qty_in)}</b>
          </span>
          <span>
            {t("Chiqim")} <b className="tabular-nums text-ink-900">{fmtNum(totals.qty_out)}</b>
          </span>
          <span>
            {t("Ko'chirish kirim")} <b className="tabular-nums text-ink-900">{fmtNum(totals.qty_transfer_in)}</b>
          </span>
          <span>
            {t("Ko'chirish chiqim")} <b className="tabular-nums text-ink-900">{fmtNum(totals.qty_transfer_out)}</b>
          </span>
          <span>
            {t("Tuzatish")} <b className="tabular-nums text-ink-900">{fmtNum(totals.qty_adjust)}</b>
          </span>
          <span>
            {t("Sof")} <b className="tabular-nums text-ink-900">{fmtNum(totals.net)}</b>
          </span>
        </p>
      )}
      {!list.data?.items.length ? (
        <Empty title={t("Harakat topilmadi")} />
      ) : (
        <>
          <Table
            head={[
              t("Tovar"),
              t("Ombor"),
              t("Kirim"),
              t("Chiqim"),
              t("Ko'chirish kirim"),
              t("Ko'chirish chiqim"),
              t("Tuzatish"),
              t("Sof"),
            ]}
          >
            {list.data.items.map((row) => (
              <tr key={`${row.warehouse_id}-${row.product_id}`}>
                <td>
                  <p className="font-semibold text-ink-900">{row.product_name}</p>
                  <p className="text-xs text-ink-400">{row.sku}</p>
                </td>
                <td className="text-ink-600">{row.warehouse_name}</td>
                <td className="tabular-nums">{fmtNum(row.qty_in)}</td>
                <td className="tabular-nums">{fmtNum(row.qty_out)}</td>
                <td className="tabular-nums">{fmtNum(row.qty_transfer_in)}</td>
                <td className="tabular-nums">{fmtNum(row.qty_transfer_out)}</td>
                <td className="tabular-nums">{fmtNum(row.qty_adjust)}</td>
                <td className={`font-bold tabular-nums ${row.net < 0 ? "text-red-700" : "text-ink-900"}`}>{fmtNum(row.net)}</td>
              </tr>
            ))}
          </Table>
          <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
        </>
      )}
    </>
  );
}

function ValueTable({ list }: { list: ReturnType<typeof usePaged<ValueRow, { totals: ValueTotals }>> }) {
  const t = useT();
  if (list.error) return <ErrorState message={list.error} onRetry={list.reload} />;
  if (list.loading && !list.data) return <Loading />;
  const totals = list.data?.totals;
  return (
    <>
      {totals && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 border-b border-ink-100 px-5 py-3 text-sm text-ink-600">
          <span>
            {t("Jami qoldiq")} <b className="tabular-nums text-ink-900">{fmtNum(totals.quantity)}</b>
          </span>
          <span>
            {t("Jami qiymat")} <b className="tabular-nums text-ink-900">{fmtMoney(totals.value)}</b>
          </span>
        </p>
      )}
      {!list.data?.items.length ? (
        <Empty title={t("Bu filtrda qoldiq yo'q")} />
      ) : (
        <>
          <Table head={[t("Tovar"), t("Ombor"), t("Miqdor"), t("Tannarx"), t("Qiymat")]}>
            {list.data.items.map((row) => (
              <tr key={`${row.warehouse_id}-${row.product_id}`}>
                <td>
                  <p className="font-semibold text-ink-900">{row.product_name}</p>
                  <p className="text-xs text-ink-400">{row.sku}</p>
                </td>
                <td className="text-ink-600">{row.warehouse_name}</td>
                <td className="tabular-nums">{fmtNum(row.quantity)}</td>
                <td className="tabular-nums">{fmtMoney(row.cost)}</td>
                <td className="font-bold tabular-nums text-ink-900">{fmtMoney(row.value)}</td>
              </tr>
            ))}
          </Table>
          <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
        </>
      )}
    </>
  );
}
