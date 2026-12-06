"use client";

import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { fmtMoney, fmtNum } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { Button } from "@/shared/ui/Button";
import { Field, Input, Select } from "@/shared/ui/Field";
import { PageHeader, Table } from "@/shared/ui/Page";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";
import { downloadFile } from "./download";
import { ReportLinks } from "./ReportLinks";

const LABEL: Record<string, MsgKey> = {
  orders: "Buyurtmalar",
  stock_movements: "Tovar harakati",
  payments: "To'lovlar",
  visits: "Tashriflar",
  status: "Holat",
  type: "Tur",
  territory: "Hudud",
  warehouse: "Ombor",
  agent: "Agent",
  category: "Kategoriya",
  method: "To'lov turi",
  total: "Summa",
  count: "Soni",
  quantity: "Miqdor",
  amount: "Summa",
};

interface FieldOpt {
  id: string;
  label: string;
  money?: boolean;
}

interface Dataset {
  id: string;
  label: string;
  dimensions: FieldOpt[];
  measures: FieldOpt[];
}

interface Pivot {
  money: boolean;
  columns: string[];
  rows: { key: string; cells: Record<string, number>; total: number }[];
  columnTotals: Record<string, number>;
  truncated: boolean;
}

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function monthStart() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

export function PivotBuilder() {
  const t = useT();
  const catalog = useApi<{ items: Dataset[] }>("/reports/pivot/datasets");
  const [dataset, setDataset] = useState("orders");
  const [row, setRow] = useState("status");
  const [col, setCol] = useState("type");
  const [value, setValue] = useState("count");
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [exportError, setExportError] = useState("");
  const [exportBusy, setExportBusy] = useState(false);

  const ds = catalog.data?.items.find((item) => item.id === dataset);
  useEffect(() => {
    if (!ds) return;
    setRow(ds.dimensions[0]?.id ?? "");
    setCol(ds.dimensions[1]?.id ?? "");
    setValue(ds.measures[0]?.id ?? "");
  }, [ds]);

  const ready = Boolean(ds && row && value && from && to);
  const path = ready
    ? `/reports/pivot?dataset=${dataset}&row=${row}&value=${value}&from=${from}&to=${to}${col ? `&col=${col}` : ""}`
    : null;
  const report = useApi<Pivot>(path);
  const money = Boolean(ds?.measures.find((item) => item.id === value)?.money);

  function name(id: string) {
    return id in LABEL ? t(LABEL[id]) : id;
  }
  function cell(id: string) {
    return id ? id : t("Bo'sh katak");
  }
  function num(n: number) {
    return money ? fmtMoney(n) : fmtNum(n);
  }

  async function exportFile(format: "csv" | "xlsx") {
    if (!path) return;
    setExportError("");
    setExportBusy(true);
    try {
      await downloadFile(`${path}&format=${format}`, `pivot-${dataset}-${from}-${to}.${format}`);
    } catch (err) {
      const fallback = format === "xlsx" ? t("Excel yuklanmadi") : t("CSV yuklanmadi");
      setExportError(err instanceof Error && err.message ? err.message : fallback);
    } finally {
      setExportBusy(false);
    }
  }

  return (
    <div className="animate-rise">
      <ReportLinks current="/dashboard/reports/builder" />
      <PageHeader
        title={t("Hisobot konstruktori")}
        description={t("Qator, ustun va qiymatni tanlang. CSV yoki Excel.")}
        actions={
          <>
            <Button onClick={() => void exportFile("csv")} disabled={!ready || exportBusy}>
              <Download className="size-4" /> {t("CSV yuklash")}
            </Button>
            <Button onClick={() => void exportFile("xlsx")} disabled={!ready || exportBusy}>
              <Download className="size-4" /> {t("Excel yuklash")}
            </Button>
          </>
        }
      />
      {exportError && (
        <div className="mb-4">
          <Alert>{exportError}</Alert>
        </div>
      )}
      <div className="card mb-4 p-4">
        {catalog.error ? (
          <ErrorState message={catalog.error} onRetry={catalog.reload} />
        ) : catalog.loading && !catalog.data ? (
          <Loading />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label={t("To'plam")}>
              <Select value={dataset} onChange={(e) => setDataset(e.target.value)}>
                {catalog.data?.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {name(item.id)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("Qator")}>
              <Select value={row} onChange={(e) => setRow(e.target.value)}>
                {ds?.dimensions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {name(item.id)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("Ustun")}>
              <Select value={col} onChange={(e) => setCol(e.target.value)}>
                <option value="">{t("Yo'q")}</option>
                {ds?.dimensions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {name(item.id)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("Qiymat maydoni")}>
              <Select value={value} onChange={(e) => setValue(e.target.value)}>
                {ds?.measures.map((item) => (
                  <option key={item.id} value={item.id}>
                    {name(item.id)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t("Dan")}>
              <Input type="date" value={from} required onChange={(e) => e.target.value && setFrom(e.target.value)} />
            </Field>
            <Field label={t("Gacha")}>
              <Input type="date" value={to} required onChange={(e) => e.target.value && setTo(e.target.value)} />
            </Field>
          </div>
        )}
      </div>
      {report.error ? (
        <ErrorState message={report.error} onRetry={report.reload} />
      ) : report.loading && !report.data ? (
        <Loading />
      ) : report.data && report.data.rows.length === 0 ? (
        <div className="card">
          <Empty title={t("Bu davrda yozuv yo'q")} />
        </div>
      ) : report.data ? (
        <div className="card">
          {report.data.truncated && (
            <div className="border-b border-ink-100 p-4">
              <Alert>{t("Eng katta 200 qator ko'rsatiladi.")}</Alert>
            </div>
          )}
          <Table head={[t("Qator"), ...report.data.columns.map(cell), t("Jami")]}>
            {report.data.rows.map((line) => (
              <tr key={line.key || "blank"}>
                <td className="font-medium">{cell(line.key)}</td>
                {report.data!.columns.map((column) => (
                  <td key={column || "blank"} className="tabular-nums">
                    {line.cells[column] ? num(line.cells[column]) : ""}
                  </td>
                ))}
                <td className="font-semibold tabular-nums">{num(line.total)}</td>
              </tr>
            ))}
            <tr>
              <td className="font-bold">{t("Jami")}</td>
              {report.data.columns.map((column) => (
                <td key={column || "blank"} className="font-bold tabular-nums">
                  {num(report.data!.columnTotals[column] ?? 0)}
                </td>
              ))}
              <td className="font-bold tabular-nums">
                {num(report.data.rows.reduce((sum, line) => sum + line.total, 0))}
              </td>
            </tr>
          </Table>
        </div>
      ) : null}
    </div>
  );
}
