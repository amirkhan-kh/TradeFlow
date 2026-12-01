"use client";

import { HandCoins, Plus, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { METHODS } from "@/features/finance/PaymentForm";
import { SupplierPayForm } from "@/features/suppliers/SupplierPayForm";
import { useT } from "@/shared/i18n/I18nProvider";
import { fmtCompact, fmtDate, fmtMoney } from "@/shared/lib/format";
import { usePaged } from "@/shared/lib/usePaged";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Modal } from "@/shared/ui/Modal";
import { KpiCard, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { Empty, ErrorState, Loading } from "@/shared/ui/States";

interface Payment {
  id: number;
  supplier_id: number;
  supplier_name: string;
  amount: number;
  method: string;
  user_name: string | null;
  created_at: string;
}
interface Summary {
  summary: { month_total: number; today_total: number; payables: number };
}

const TONE = { cash: "green", card: "blue", transfer: "violet" } as const;

export function SupplierPayables() {
  const t = useT();
  const list = usePaged<Payment, Summary>("/suppliers/payments");
  const [open, setOpen] = useState(false);
  const s = list.data?.summary;

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setOpen(true)}>
          <Plus className="size-4" /> {t("Yetkazuvchiga to'lov")}
        </Button>
      </div>
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard label={t("Bugun to'landi")} value={s ? fmtCompact(s.today_total) : "…"} icon={Wallet} />
        <KpiCard label={t("Shu oy to'landi")} value={s ? fmtCompact(s.month_total) : "…"} icon={Wallet} tone="navy" />
        <KpiCard
          label={t("Yetkazuvchilarga qarz")}
          value={s ? fmtCompact(s.payables) : "…"}
          icon={HandCoins}
          tone="amber"
          hint={
            <Link href="/dashboard/suppliers" className="font-semibold text-brand-700 hover:underline">
              {t("ro'yxat →")}
            </Link>
          }
        />
      </div>
      <div className="card">
        <div className="flex justify-end border-b border-ink-100 p-4">
          <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Yetkazuvchi")} />
        </div>
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.items.length ? (
          <Empty title={t("Yetkazuvchi to'lovi topilmadi")} />
        ) : (
          <>
            <Table head={[t("Sana"), t("Yetkazuvchi"), t("Turi"), t("Summa"), t("Qabul qildi")]}>
              {list.data.items.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap text-ink-500">{fmtDate(p.created_at, true)}</td>
                  <td>
                    <Link href={`/dashboard/suppliers/${p.supplier_id}`} className="font-medium text-ink-900 hover:text-brand-700">
                      {p.supplier_name}
                    </Link>
                  </td>
                  <td>
                    <Badge tone={TONE[p.method as keyof typeof TONE]}>{METHODS[p.method] ? t(METHODS[p.method]) : p.method}</Badge>
                  </td>
                  <td className="font-bold text-ink-900 tabular-nums">{fmtMoney(p.amount)}</td>
                  <td className="text-ink-500">{p.user_name ?? "—"}</td>
                </tr>
              ))}
            </Table>
            <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
          </>
        )}
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={t("Yetkazuvchiga to'lov")}>
        {open && (
          <SupplierPayForm
            onDone={() => {
              setOpen(false);
              list.reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}
