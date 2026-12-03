"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { fmtMoney } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { usePaged } from "@/shared/lib/usePaged";
import { Button } from "@/shared/ui/Button";
import { Field, Input } from "@/shared/ui/Field";
import { Modal } from "@/shared/ui/Modal";
import { PageHeader, Pagination, SearchInput, Table } from "@/shared/ui/Page";
import { SearchSelect } from "@/shared/ui/SearchSelect";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

interface PriceList {
  id: number;
  name: string;
  active: boolean;
  item_count: number;
}

interface PriceItem {
  product_id: number;
  sku: string;
  name: string;
  price: number;
  base_price: number;
}

interface Detail extends PriceList {
  items: PriceItem[];
}

export function PriceListsView() {
  const t = useT();
  const list = usePaged<PriceList>("/price-lists");
  const [editing, setEditing] = useState<Partial<PriceList> | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const detail = useApi<Detail>(openId ? `/price-lists/${openId}` : null);

  return (
    <div className="animate-rise space-y-6">
      <PageHeader
        title={t("Narx turlari")}
        description={t("Mijozga alohida narx. Bo'sh qator asosiy narxdan ketadi.")}
        actions={
          <Button onClick={() => setEditing({ active: true })}>
            <Plus className="size-4" /> {t("Yangi narx turi")}
          </Button>
        }
      />
      <div className="card">
        <div className="border-b border-ink-100 p-4">
          <SearchInput value={list.q} onChange={list.setQ} placeholder={t("Nomi yoki kod…")} />
        </div>
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : list.loading && !list.data ? (
          <Loading />
        ) : !list.data?.items.length ? (
          <Empty title={t("Narx turi topilmadi")} hint={t("Yangi narx turi qo'shing")} />
        ) : (
          <>
            <Table head={[t("Narx turi"), t("Tovarlar"), t("Holat"), ""]}>
              {list.data.items.map((row) => (
                <tr key={row.id} className={row.id === openId ? "bg-brand-50" : undefined}>
                  <td>
                    <button type="button" className="font-semibold text-ink-900 hover:text-brand-700" onClick={() => setOpenId(row.id)}>
                      {row.name}
                    </button>
                  </td>
                  <td className="tabular-nums">{row.item_count}</td>
                  <td>{row.active ? t("Faol") : t("Nofaol")}</td>
                  <td>
                    <button
                      type="button"
                      onClick={() => setEditing(row)}
                      className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                      aria-label={t("Tahrirlash")}
                    >
                      <Pencil className="size-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </Table>
            <Pagination page={list.page} limit={list.data.limit} total={list.data.total} onChange={list.setPage} />
          </>
        )}
      </div>

      {openId && (
        <section className="card">
          <div className="border-b border-ink-100 px-5 py-4">
            <h2 className="font-bold">{detail.data?.name ?? t("Narx turi")}</h2>
            <p className="text-xs text-ink-500">{t("Bu turda narxi yo'q tovar asosiy narxda ketadi.")}</p>
          </div>
          {detail.error ? (
            <ErrorState message={detail.error} onRetry={detail.reload} />
          ) : detail.loading && !detail.data ? (
            <Loading />
          ) : (
            <>
              <ItemForm
                listId={openId}
                onDone={() => {
                  detail.reload();
                  list.reload();
                }}
              />
              {!detail.data?.items.length ? (
                <Empty title={t("Bu turda narx yo'q")} hint={t("Tovar qo'shing. Qolganlari asosiy narxda qoladi.")} />
              ) : (
                <Table head={[t("Tovar"), "SKU", t("Asosiy narx"), t("Narx turi"), ""]}>
                  {detail.data.items.map((item) => (
                    <tr key={item.product_id}>
                      <td className="font-medium">{item.name}</td>
                      <td className="text-ink-500">{item.sku}</td>
                      <td className="tabular-nums text-ink-500">{fmtMoney(item.base_price)}</td>
                      <td className="font-semibold tabular-nums">{fmtMoney(item.price)}</td>
                      <td>
                        <button
                          type="button"
                          className="rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-600"
                          aria-label={t("Narxni olib tashlash")}
                          onClick={async () => {
                            await api(`/price-lists/${openId}/items/${item.product_id}`, { method: "DELETE" });
                            detail.reload();
                            list.reload();
                          }}
                        >
                          <Trash2 className="size-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </>
          )}
        </section>
      )}

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? t("Narx turini tahrirlash") : t("Yangi narx turi")}>
        {editing && (
          <ListForm
            initial={editing}
            onDone={() => {
              setEditing(null);
              list.reload();
              detail.reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function ListForm({ initial, onDone }: { initial: Partial<PriceList>; onDone: () => void }) {
  const t = useT();
  const [active, setActive] = useState(initial.active !== false);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name") ?? "");
    setSaving(true);
    setError(undefined);
    try {
      await api(initial.id ? `/price-lists/${initial.id}` : "/price-lists", {
        method: initial.id ? "PATCH" : "POST",
        json: { name, active },
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Field label={t("Nomi")}>
        <Input name="name" required minLength={2} maxLength={80} defaultValue={initial.name ?? ""} />
      </Field>
      <label className="flex items-center gap-2 text-sm text-ink-700">
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        {t("Faol")}
      </label>
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          {saving ? t("Saqlanmoqda…") : t("Saqlash")}
        </Button>
      </div>
    </form>
  );
}

function ItemForm({ listId, onDone }: { listId: number; onDone: () => void }) {
  const t = useT();
  const [product, setProduct] = useState<{ id: number; name: string; sku: string } | null>(null);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!product) return;
    const price = new FormData(e.currentTarget).get("price");
    setSaving(true);
    setError(undefined);
    try {
      await api(`/price-lists/${listId}/items`, { method: "PUT", json: { product_id: product.id, price } });
      setProduct(null);
      e.currentTarget.reset();
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3 border-b border-ink-100 p-4 sm:grid-cols-[1fr_160px_auto] sm:items-end">
      <Field label={t("Tovar")}>
        <SearchSelect
          path="/products"
          params={{ active: "true" }}
          value={product}
          onChange={setProduct}
          display={(item) => item.name}
          hint={(item) => item.sku}
          placeholder={t("Tovar qidiring…")}
          aria-label={t("Tovar")}
        />
      </Field>
      <Field label={t("Narx")}>
        <Input name="price" type="number" min={0} step="0.01" required />
      </Field>
      <Button type="submit" disabled={!product || saving}>
        {t("Qo'shish")}
      </Button>
      {error && <div className="sm:col-span-3"><Alert>{error}</Alert></div>}
    </form>
  );
}
