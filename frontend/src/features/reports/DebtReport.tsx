"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { fmtMoney, fmtNum } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { Button } from "@/shared/ui/Button";
import { PageHeader, Table } from "@/shared/ui/Page";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";
import { downloadCsv } from "./download";
import { ReportLinks } from "./ReportLinks";

interface DebtRow {
  territory_id: number | null;
  territory_name: string | null;
  clients: number;
  debtors: number;
  balance: number;
}

interface Debts {
  items: DebtRow[];
  totals: { clients: number; debtors: number; balance: number };
}

export function DebtReport() {
  const t = useT();
  const report = useApi<Debts>("/reports/debts");
  const [csvError, setCsvError] = useState("");
  const [csvBusy, setCsvBusy] = useState(false);

  async function exportCsv() {
    setCsvError("");
    setCsvBusy(true);
    try {
      await downloadCsv("/reports/debts?format=csv", "debts-territory.csv");
    } catch (err) {
      setCsvError(err instanceof Error && err.message ? err.message : t("CSV yuklanmadi"));
    } finally {
      setCsvBusy(false);
    }
  }

  const data = report.data;

  return (
    <div className="animate-rise">
      <ReportLinks current="/dashboard/reports/debts" />
      <PageHeader
        title={t("Qarz hisoboti")}
        description={t("Mijoz qarzi hudud bo'yicha. Qarzdor — balansi noldan katta mijoz.")}
        actions={
          <Button onClick={exportCsv} disabled={csvBusy}>
            <Download className="size-4" /> {t("CSV yuklash")}
          </Button>
        }
      />
      {csvError && <Alert>{csvError}</Alert>}
      <div className="card">
        {report.error ? (
          <ErrorState message={report.error} onRetry={report.reload} />
        ) : report.loading && !data ? (
          <Loading />
        ) : !data?.items.length ? (
          <Empty title={t("Mijoz topilmadi")} />
        ) : (
          <Table head={[t("Hudud"), t("Mijozlar"), t("Qarzdorlar"), t("Qarz")]}>
            {data.items.map((row) => (
              <tr key={row.territory_id ?? "none"}>
                <td className="font-medium">{row.territory_name ?? t("Hududsiz")}</td>
                <td className="tabular-nums">{fmtNum(row.clients)}</td>
                <td className="tabular-nums">{fmtNum(row.debtors)}</td>
                <td className="font-semibold tabular-nums">{fmtMoney(row.balance)}</td>
              </tr>
            ))}
            <tr>
              <td className="font-bold">{t("Jami")}</td>
              <td className="font-bold tabular-nums">{fmtNum(data.totals.clients)}</td>
              <td className="font-bold tabular-nums">{fmtNum(data.totals.debtors)}</td>
              <td className="font-bold tabular-nums">{fmtMoney(data.totals.balance)}</td>
            </tr>
          </Table>
        )}
      </div>
    </div>
  );
}
