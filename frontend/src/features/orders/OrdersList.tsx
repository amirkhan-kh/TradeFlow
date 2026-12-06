"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { fmtDate, fmtMoney } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { usePaged } from "@/shared/lib/usePaged";
import { StatusBadge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Modal } from "@/shared/ui/Modal";
import { Chips, PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { TerritorySelect, type TerritoryOption } from "@/shared/ui/SearchSelect";
import { Empty, ErrorState, Loading } from "@/shared/ui/States";
import { ImportStatuses } from "./ImportStatuses";
import { OrderForm, type OrderType } from "./OrderForm";

interface Order {
  id: number;
  number: string;
  status: string;
  total: number;
  discount_pct: number;
  created_at: string;
  client_name: string;
  region: string;
  territory_name: string | null;
  agent_name: string | null;
  warehouse_name: string;
  items_count: number;
  type: string;
}

const TYPES: { value: string; label: MsgKey }[] = [
  { value: "", label: "Barcha turlar" },
  { value: "sale", label: "Sotish" },
  { value: "shelf_return", label: "Javondan qaytarish" },
  { value: "exchange", label: "Almashtirish" },
];

const STATUSES: { value: string; label: MsgKey }[] = [
  { value: "", label: "Barchasi" },
  { value: "new", label: "Yangi" },
  { value: "confirmed", label: "Tasdiqlangan" },
  { value: "shipped", label: "Yuklangan" },
  { value: "delivered", label: "Yetkazildi" },
  { value: "cancelled", label: "Bekor" },
  { value: "returned", label: "Qaytarildi" },
];

export function OrdersList() {
  const t = useT();
  const [territory, setTerritory] = useState<TerritoryOption | null>(null);
  const [type, setType] = useState("");
  const [fromPhone, setFromPhone] = useState(false);
  const list = usePaged<Order, { counts: Record<string, number> }>("/orders", "", {
    territory_id: territory ? String(territory.id) : undefined,
    type: type || undefined,
    from_phone: fromPhone ? "1" : undefined,
  });
  const [draft, setDraft] = useState<OrderType | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const me = useApi<{ user: { role: string } }>("/auth/me");
  const admin = me.data?.user.role === "admin";

  return (
    <div className="animate-rise">
      <PageHeader
        title={t("Buyurtmalar")}
        description={t("Buyurtma → tasdiqlash (qoldiq band qilinadi) → yuklash → yetkazish")}
        actions={
          <>
            {admin && (
              <Button variant="secondary" onClick={() => setImportOpen(true)}>
                {t("Status import")}
              </Button>
            )}
            <Button variant="secondary" onClick={() => setDraft("shelf_return")}>
              {t("Javondan qaytarish")}
            </Button>
            <Button variant="secondary" onClick={() => setDraft("exchange")}>
              {t("Almashtirish")}
            </Button>
            <Button onClick={() => setDraft("sale")}>
              <Plus className="size-4" /> {t("Yangi buyurtma")}
            </Button>
          </>
        }
      />
      <div className="card">
        <div className="flex flex-col gap-3 border-b border-ink-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-2">
            <Chips options={STATUSES.map((s) => ({ ...s, label: t(s.label) }))} value={list.status} onChange={list.setStatus} counts={list.data?.counts} />
            <Chips
              options={TYPES.map((item) => ({ ...item, label: t(item.label) }))}
              value={type}
              onChange={(next) => {
                setType(next);
                list.setPage(1);
              }}
            />
            <Chips
              options={[
                { value: "", label: t("Barcha manbalar") },
                { value: "1", label: t("Telefondan") },
              ]}
              value={fromPhone ? "1" : ""}
              onChange={(next) => {
                setFromPhone(next === "1");
                list.setPage(1);
              }}
            />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="w-full sm:w-52">
              <TerritorySelect
                params={{ active: "true" }}
                value={territory}
                onChange={(v) => {
                  setTerritory(v);
                  list.setPage(1);
                }}
                placeholder={t("Barcha hududlar")}
                aria-label={t("Hudud")}
              />
            </div>
            <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Raqam yoki mijoz…")} />
          </div>
        </div>
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.items.length ? (
          <Empty title={t("Buyurtma topilmadi")} hint={t("Filtrni o'zgartiring yoki yangi buyurtma yarating")} />
        ) : (
          <>
            <Table head={[t("Raqam"), t("Mijoz"), t("Agent"), t("Ombor"), t("Pozitsiya"), t("Summa"), t("Holat"), t("Sana")]}>
              {list.data.items.map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link href={`/dashboard/orders/${o.id}`} className="font-semibold text-brand-700 hover:underline">
                      {o.number}
                    </Link>
                    <div className="mt-1">
                      <StatusBadge status={o.type ?? "sale"} />
                    </div>
                  </td>
                  <td>
                    <p className="font-medium text-ink-900">{o.client_name}</p>
                    <p className="text-xs text-ink-500">{o.territory_name ?? o.region}</p>
                  </td>
                  <td className="text-ink-600">{o.agent_name ?? "—"}</td>
                  <td className="text-ink-600">{o.warehouse_name}</td>
                  <td className="text-ink-600">{o.items_count}</td>
                  <td className="font-semibold whitespace-nowrap text-ink-900 tabular-nums">
                    {fmtMoney(o.total)}
                    {o.discount_pct > 0 && <span className="ml-1 text-xs text-brand-600">−{o.discount_pct}%</span>}
                  </td>
                  <td>
                    <StatusBadge status={o.status} />
                  </td>
                  <td className="whitespace-nowrap text-ink-500">{fmtDate(o.created_at, true)}</td>
                </tr>
              ))}
            </Table>
            <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
          </>
        )}
      </div>

      {importOpen && (
        <ImportStatuses
          onClose={() => setImportOpen(false)}
          onDone={() => {
            setImportOpen(false);
            list.reload();
          }}
        />
      )}

      <Modal
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={t(draft === "shelf_return" ? "Javondan qaytarish" : draft === "exchange" ? "Almashtirish" : "Yangi buyurtma")}
        description={t("Narxlar mijozning narx turidan olinadi. Turda yo'q tovar asosiy narxda ketadi.")}
        wide
      >
        {draft && (
          <OrderForm
            initialType={draft}
            onDone={() => {
              setDraft(null);
              list.reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}
