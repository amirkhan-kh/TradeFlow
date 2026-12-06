"use client";

import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { fmtMoney, fmtNum } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { Button } from "@/shared/ui/Button";
import { Field, Input } from "@/shared/ui/Field";
import { PageHeader, Pagination, Table } from "@/shared/ui/Page";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";
import { downloadCsv } from "./download";
import { ReportLinks } from "./ReportLinks";

interface RfmRow {
  client_id: number;
  client_name: string;
  recency_days: number;
  frequency: number;
  monetary: number;
  r: number;
  f: number;
  m: number;
  segment: "champion" | "new" | "risk" | "sleeping" | "regular";
}

interface RfmReportData {
  items: RfmRow[];
  total: number;
  page: number;
  limit: number;
}

const SEGMENT: Record<RfmRow["segment"], MsgKey> = {
  champion: "Sodiq",
  new: "Yangi",
  risk: "Xavfda",
  sleeping: "Uxlayotgan",
  regular: "Oddiy",
};

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function monthStart() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

export function RfmReport() {
  const t = useT();
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [q, setQ] = useState("");
  const [needle, setNeedle] = useState("");
  const [page, setPage] = useState(1);
  const [csvError, setCsvError] = useState("");
  const [csvBusy, setCsvBusy] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setNeedle(q.trim()), 300);
    return () => clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [from, to, needle]);

  const path = `/reports/rfm?from=${from}&to=${to}&page=${page}&limit=20${needle ? `&q=${encodeURIComponent(needle)}` : ""}`;
  const report = useApi<RfmReportData>(path);
  const data = report.data;

  async function exportCsv() {
    setCsvError("");
    setCsvBusy(true);
    try {
      const query = needle ? `&q=${encodeURIComponent(needle)}` : "";
      await downloadCsv(`/reports/rfm?format=csv&from=${from}&to=${to}${query}`, `rfm-${from}-${to}.csv`);
    } catch (err) {
      setCsvError(err instanceof Error && err.message ? err.message : t("CSV yuklanmadi"));
    } finally {
      setCsvBusy(false);
    }
  }

  return (
    <div className="animate-rise">
      <ReportLinks current="/dashboard/reports/rfm" />
      <PageHeader title={t("RFM hisoboti")} description={t("Oxirgi jo'natilgan sotuv, buyurtma soni va summa. Qaytarish hisobga kirmaydi.")} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label={t("Dan")} className="sm:w-44">
          <Input type="date" value={from} required onChange={(e) => e.target.value && setFrom(e.target.value)} />
        </Field>
        <Field label={t("Gacha")} className="sm:w-44">
          <Input type="date" value={to} required onChange={(e) => e.target.value && setTo(e.target.value)} />
        </Field>
        <Field label={t("Mijoz")} className="sm:w-56">
          <Input value={q} onChange={(e) => setQ(e.target.value)} />
        </Field>
        <Button size="sm" variant="secondary" disabled={csvBusy} onClick={() => void exportCsv()}>
          <Download className="size-4" /> {t("CSV yuklash")}
        </Button>
      </div>
      {csvError && <Alert>{csvError}</Alert>}
      {report.error ? (
        <ErrorState message={report.error} onRetry={report.reload} />
      ) : report.loading && !data ? (
        <Loading />
      ) : data && data.items.length === 0 ? (
        <Empty title={t("Yozuv topilmadi")} />
      ) : data ? (
        <div className="card">
          <Table head={[t("Mijoz"), t("Oxirgi xarid"), t("Chastota"), t("Summa"), "R", "F", "M", t("Segment")]}>
            {data.items.map((row) => (
              <tr key={row.client_id}>
                <td className="font-medium">{row.client_name}</td>
                <td className="tabular-nums">{fmtNum(row.recency_days)}</td>
                <td className="tabular-nums">{fmtNum(row.frequency)}</td>
                <td className="font-semibold tabular-nums">{fmtMoney(row.monetary)}</td>
                <td className="tabular-nums">{row.r}</td>
                <td className="tabular-nums">{row.f}</td>
                <td className="tabular-nums">{row.m}</td>
                <td>{t(SEGMENT[row.segment])}</td>
              </tr>
            ))}
          </Table>
          <Pagination page={data.page} limit={data.limit} total={data.total} onChange={setPage} />
        </div>
      ) : null}
    </div>
  );
}
