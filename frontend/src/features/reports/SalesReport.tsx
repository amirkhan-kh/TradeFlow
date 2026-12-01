"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { Donut } from "@/features/dashboard/Charts";
import { useT } from "@/shared/i18n/I18nProvider";
import { fmtMoney, fmtNum } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { Button } from "@/shared/ui/Button";
import { Field, Input } from "@/shared/ui/Field";
import { PageHeader, Table } from "@/shared/ui/Page";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";
import { downloadCsv } from "./download";
import { ReportLinks } from "./ReportLinks";

interface TerritoryRow {
  territory_id: number | null;
  territory_name: string | null;
  okb: number;
  akb: number;
  sales: number;
}

interface NamedRow {
  name: string | null;
  sales: number;
}

interface Sales {
  territories: TerritoryRow[];
  categories: NamedRow[];
  channels: NamedRow[];
}

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function monthStart() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

export function SalesReport() {
  const t = useT();
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const report = useApi<Sales>(from && to ? `/reports/sales?from=${from}&to=${to}` : null);
  const [csvError, setCsvError] = useState("");
  const [csvBusy, setCsvBusy] = useState(false);

  async function exportCsv(part: "territories" | "categories" | "channels") {
    setCsvError("");
    setCsvBusy(true);
    try {
      await downloadCsv(`/reports/sales?format=csv&part=${part}&from=${from}&to=${to}`, `sales-${part}-${from}-${to}.csv`);
    } catch (err) {
      setCsvError(err instanceof Error && err.message ? err.message : t("CSV yuklanmadi"));
    } finally {
      setCsvBusy(false);
    }
  }

  const data = report.data;
  const pie = (data?.channels ?? []).filter((row) => row.sales > 0).map((row) => ({ name: row.name ?? t("Kanalsiz"), sales: row.sales }));

  return (
    <div className="animate-rise">
      <ReportLinks current="/dashboard/reports/sales" />
      <PageHeader
        title={t("Sotuv hisoboti")}
        description={t("AKB — davrda sotuv qilgan mijoz. OKB — hududdagi barcha mijozlar.")}
      />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Field label={t("Dan")} className="sm:w-44">
          <Input type="date" value={from} required onChange={(e) => e.target.value && setFrom(e.target.value)} />
        </Field>
        <Field label={t("Gacha")} className="sm:w-44">
          <Input type="date" value={to} required onChange={(e) => e.target.value && setTo(e.target.value)} />
        </Field>
      </div>
      {csvError && <Alert>{csvError}</Alert>}
      {report.error ? (
        <ErrorState message={report.error} onRetry={report.reload} />
      ) : report.loading && !data ? (
        <Loading />
      ) : data ? (
        <div className="flex flex-col gap-4">
          <section className="card">
            <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-4 py-3">
              <h2 className="text-sm font-semibold text-ink-900">{t("Hudud")}</h2>
              <Button size="sm" variant="secondary" disabled={csvBusy} onClick={() => void exportCsv("territories")}>
                <Download className="size-4" /> {t("CSV yuklash")}
              </Button>
            </div>
            {data.territories.length === 0 ? (
              <Empty title={t("Hudud topilmadi")} />
            ) : (
              <Table head={[t("Hudud"), t("OKB"), t("AKB"), t("Qamrov"), t("Sotuv")]}>
                {data.territories.map((row) => (
                  <tr key={row.territory_id ?? "none"}>
                    <td className="font-medium">{row.territory_name ?? t("Hududsiz")}</td>
                    <td className="tabular-nums">{fmtNum(row.okb)}</td>
                    <td className="tabular-nums">{fmtNum(row.akb)}</td>
                    <td className="tabular-nums text-ink-600">{row.okb ? `${Math.round((row.akb / row.okb) * 100)}%` : "—"}</td>
                    <td className="font-semibold tabular-nums">{fmtMoney(row.sales)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </section>
          <section className="card">
            <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-4 py-3">
              <h2 className="text-sm font-semibold text-ink-900">{t("Kategoriya")}</h2>
              <Button size="sm" variant="secondary" disabled={csvBusy} onClick={() => void exportCsv("categories")}>
                <Download className="size-4" /> {t("CSV yuklash")}
              </Button>
            </div>
            {data.categories.length === 0 ? (
              <Empty title={t("Sotuv topilmadi")} />
            ) : (
              <Table head={[t("Kategoriya"), t("Sotuv")]}>
                {data.categories.map((row) => (
                  <tr key={row.name ?? "none"}>
                    <td className="font-medium">{row.name ?? t("Kategoriyasiz")}</td>
                    <td className="font-semibold tabular-nums">{fmtMoney(row.sales)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </section>
          <section className="card">
            <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-4 py-3">
              <h2 className="text-sm font-semibold text-ink-900">{t("Kanal")}</h2>
              <Button size="sm" variant="secondary" disabled={csvBusy} onClick={() => void exportCsv("channels")}>
                <Download className="size-4" /> {t("CSV yuklash")}
              </Button>
            </div>
            {data.channels.length === 0 ? (
              <Empty title={t("Sotuv topilmadi")} />
            ) : (
              <div className="grid gap-4 p-4 lg:grid-cols-2">
                {pie.length > 0 ? <Donut data={pie} nameKey="name" valueKey="sales" money /> : <Empty title={t("Sotuv topilmadi")} />}
                <Table head={[t("Kanal"), t("Sotuv")]}>
                  {data.channels.map((row) => (
                    <tr key={row.name ?? "none"}>
                      <td className="font-medium">{row.name ?? t("Kanalsiz")}</td>
                      <td className="font-semibold tabular-nums">{fmtMoney(row.sales)}</td>
                    </tr>
                  ))}
                </Table>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
