"use client";

import { ChevronLeft, FileText, HandCoins, Link2, MapPin, Pencil, Phone, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { fmtDate, fmtMoney } from "@/shared/lib/format";
import { useApi } from "@/shared/lib/useApi";
import { Button } from "@/shared/ui/Button";
import { Field, Input } from "@/shared/ui/Field";
import { SearchSelect } from "@/shared/ui/SearchSelect";
import { Modal } from "@/shared/ui/Modal";
import { Table } from "@/shared/ui/Page";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";
import { METHODS, PaymentForm } from "../finance/PaymentForm";
import { PaymentLinks } from "./PaymentLinks";

interface ClientFull {
  id: number;
  name: string;
  owner_name: string | null;
  phone: string | null;
  region: string;
  territory_id: number | null;
  territory_name: string | null;
  address: string | null;
  inn: string | null;
  segment: string;
  agent_id: number | null;
  agent_name: string | null;
  credit_limit: number;
  balance: number;
  channel_id: number | null;
  price_list_id: number | null;
  price_list_name: string | null;
  lat: number | null;
  lng: number | null;
  ledger: { kind: "order" | "payment"; ref: string; debit: number; credit: number; at: string }[];
}

export function ClientDetail({ id }: { id: string }) {
  const t = useT();
  const { data: c, error, loading, reload } = useApi<ClientFull>(`/clients/${id}`);
  const [pay, setPay] = useState(false);
  const [link, setLink] = useState(false);
  const [geo, setGeo] = useState(false);
  const [listOpen, setListOpen] = useState(false);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading && !c) return <Loading />;
  if (!c) return null;

  const debit = c.ledger.reduce((s, l) => s + l.debit, 0);
  const credit = c.ledger.reduce((s, l) => s + l.credit, 0);
  const usage = c.credit_limit ? (c.balance / c.credit_limit) * 100 : 0;
  const hasGeo = c.lat != null && c.lng != null;

  return (
    <div className="animate-rise space-y-6">
      <div>
        <Link href="/dashboard/clients" className="inline-flex items-center gap-1 text-sm text-ink-500 hover:text-brand-700">
          <ChevronLeft className="size-4" /> {t("Mijozlar")}
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-extrabold text-ink-900">{c.name}</h1>
          <span className="rounded-lg bg-brand-100 px-2 py-0.5 text-xs font-extrabold text-brand-800">{t("{s} segment", { s: c.segment })}</span>
          <Button variant="secondary" className="ml-auto" onClick={() => setLink(true)}>
            <Link2 className="size-4" /> {t("Onlayn to'lov havolasi")}
          </Button>
          <Button onClick={() => setPay(true)}>
            <HandCoins className="size-4" /> {t("To'lov qabul qilish")}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card space-y-3 p-5 text-sm">
          <p className="flex items-center gap-2 text-ink-700">
            <UserRound className="size-4 text-ink-400" /> {c.owner_name ?? "—"}
          </p>
          <p className="flex items-center gap-2 text-ink-700">
            <Phone className="size-4 text-ink-400" /> {c.phone ?? "—"}
          </p>
          <p className="flex items-center gap-2 text-ink-700">
            <MapPin className="size-4 text-ink-400" /> {c.address ?? c.territory_name ?? c.region}
          </p>
          <p className="flex items-center justify-between gap-2 text-ink-700">
            <span>{t("Narx turi")}: {c.price_list_name ?? t("Asosiy narx")}</span>
            <button type="button" onClick={() => setListOpen(true)} className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label={t("Narx turini tahrirlash")}>
              <Pencil className="size-3.5" />
            </button>
          </p>
          <p className="flex items-center gap-2 text-ink-700">
            <FileText className="size-4 text-ink-400" /> INN: {c.inn ?? "—"}
          </p>
          <p className="text-ink-500">
            {t("Agent:")} <b className="text-ink-800">{c.agent_name ?? "—"}</b>
          </p>
          <div className="border-t border-ink-100 pt-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">{t("Koordinatalar")}</p>
              <button type="button" onClick={() => setGeo(true)} className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700" aria-label={t("Koordinatalarni tahrirlash")}>
                <Pencil className="size-3.5" />
              </button>
            </div>
            <p className="mt-1 font-mono text-ink-800 tabular-nums">
              {hasGeo ? t("{lat}, {lng}", { lat: Number(c.lat).toFixed(5), lng: Number(c.lng).toFixed(5) }) : t("Koordinat yo'q")}
            </p>
          </div>
        </section>
        <section className="card p-5 lg:col-span-2">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="text-sm text-ink-500">{t("Joriy qarz")}</p>
              <p className={`mt-1 text-2xl font-extrabold tabular-nums ${c.balance > c.credit_limit && c.credit_limit ? "text-red-600" : "text-ink-900"}`}>{fmtMoney(c.balance)}</p>
            </div>
            <div>
              <p className="text-sm text-ink-500">{t("Kredit limiti")}</p>
              <p className="mt-1 text-2xl font-extrabold text-ink-900 tabular-nums">{c.credit_limit ? fmtMoney(c.credit_limit) : t("Cheksiz")}</p>
            </div>
            <div>
              <p className="text-sm text-ink-500">{t("Limitdan foydalanish")}</p>
              <p className="mt-1 text-2xl font-extrabold text-ink-900">{c.credit_limit ? `${usage.toFixed(0)}%` : "—"}</p>
            </div>
          </div>
          <div className="mt-4 h-2.5 overflow-hidden rounded-full bg-ink-100">
            <div className={`h-full rounded-full ${usage > 100 ? "bg-red-500" : usage > 75 ? "bg-amber-400" : "bg-brand-500"}`} style={{ width: `${Math.min(100, Math.max(0, usage))}%` }} />
          </div>
        </section>
      </div>

      <section className="card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-100 px-5 py-4">
          <h2 className="font-bold">{t("Akt sverka (o'zaro hisob-kitob)")}</h2>
          <p className="text-sm text-ink-500">
            {t("Yuklangan:")} <b className="text-ink-900">{fmtMoney(debit)}</b> · {t("To'langan:")} <b className="text-brand-700">{fmtMoney(credit)}</b>
          </p>
        </div>
        {c.ledger.length === 0 ? (
          <Empty title={t("Operatsiyalar yo'q")} />
        ) : (
          <Table head={[t("Sana"), t("Operatsiya"), t("Hujjat"), t("Debet (yuklandi)"), t("Kredit (to'landi)")]}>
            {c.ledger.map((l, i) => (
              <tr key={i}>
                <td className="whitespace-nowrap text-ink-500">{fmtDate(l.at, true)}</td>
                <td className="font-medium">{l.kind === "order" ? t("Yuklab berildi") : t("To'lov")}</td>
                <td className="text-ink-600">{l.kind === "payment" ? (METHODS[l.ref] ? t(METHODS[l.ref]) : l.ref) : l.ref}</td>
                <td className="font-semibold tabular-nums">{l.debit ? fmtMoney(l.debit) : ""}</td>
                <td className="font-semibold text-brand-700 tabular-nums">{l.credit ? fmtMoney(l.credit) : ""}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      <Modal open={pay} onClose={() => setPay(false)} title={t("To'lov qabul qilish")} description={t("{name} — joriy qarz {sum}", { name: c.name, sum: fmtMoney(c.balance) })}>
        {pay && (
          <PaymentForm
            clientId={c.id}
            onDone={() => {
              setPay(false);
              reload();
            }}
          />
        )}
      </Modal>
      <Modal open={link} onClose={() => setLink(false)} title={t("Onlayn to'lov havolasi")} description={t("Payme / Click havolasini mijozga SMS yoki Telegram orqali yuboring")}>
        {link && <PaymentLinks clientId={c.id} debt={c.balance} />}
      </Modal>
      <Modal open={listOpen} onClose={() => setListOpen(false)} title={t("Narx turi")}>
        {listOpen && (
          <PriceListForm
            client={c}
            onDone={() => {
              setListOpen(false);
              reload();
            }}
          />
        )}
      </Modal>
      <Modal open={geo} onClose={() => setGeo(false)} title={t("Koordinatalarni tahrirlash")}>
        {geo && (
          <GeoForm
            client={c}
            onDone={() => {
              setGeo(false);
              reload();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function GeoForm({ client, onDone }: { client: ClientFull; onDone: () => void }) {
  const t = useT();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSaving(true);
    setError(undefined);
    try {
      await api(`/clients/${client.id}`, {
        method: "PUT",
        json: {
          name: client.name,
          owner_name: client.owner_name ?? undefined,
          phone: client.phone ?? undefined,
          region: client.region,
          address: client.address ?? undefined,
          inn: client.inn ?? undefined,
          segment: client.segment,
          agent_id: client.agent_id,
          credit_limit: client.credit_limit,
          territory_id: client.territory_id,
          price_list_id: client.price_list_id,
          lat: f.lat === "" ? null : Number(f.lat),
          lng: f.lng === "" ? null : Number(f.lng),
        },
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
      <Field label={t("Kenglik")}>
        <Input name="lat" type="number" step="any" min={-90} max={90} defaultValue={client.lat ?? ""} placeholder="41.3111" />
      </Field>
      <Field label={t("Uzunlik")}>
        <Input name="lng" type="number" step="any" min={-180} max={180} defaultValue={client.lng ?? ""} placeholder="69.2797" />
      </Field>
      <div className="sm:col-span-2">
        <Button type="button" variant="secondary" disabled title={t("Xarita tanlash 6.1e da ochiladi")}>
          <MapPin className="size-4" /> {t("Xaritada belgilash")}
        </Button>
      </div>
      {error && (
        <div className="sm:col-span-2">
          <Alert>{error}</Alert>
        </div>
      )}
      <Button type="submit" className="sm:col-span-2" disabled={saving}>
        {t("Saqlash")}
      </Button>
    </form>
  );
}

function PriceListForm({ client, onDone }: { client: ClientFull; onDone: () => void }) {
  const t = useT();
  const [list, setList] = useState<{ id: number; name: string } | null>(
    client.price_list_id ? { id: client.price_list_id, name: client.price_list_name ?? "" } : null,
  );
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      await api(`/clients/${client.id}`, {
        method: "PUT",
        json: {
          name: client.name,
          owner_name: client.owner_name ?? undefined,
          phone: client.phone ?? undefined,
          region: client.region,
          address: client.address ?? undefined,
          inn: client.inn ?? undefined,
          segment: client.segment,
          agent_id: client.agent_id,
          credit_limit: client.credit_limit,
          territory_id: client.territory_id,
          channel_id: client.channel_id,
          price_list_id: list?.id ?? null,
          lat: client.lat,
          lng: client.lng,
        },
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Field label={t("Narx turi")}>
        <SearchSelect
          path="/price-lists"
          params={{ active: "true" }}
          value={list}
          onChange={setList}
          display={(item) => item.name}
          placeholder={t("Asosiy narx")}
          aria-label={t("Narx turi")}
        />
      </Field>
      <p className="text-xs text-ink-500">{t("Bo'sh qoldirilsa buyurtma asosiy narxdan ketadi.")}</p>
      {error && <Alert>{error}</Alert>}
      <div className="flex justify-end">
        <Button type="submit" disabled={saving}>
          {saving ? t("Saqlanmoqda…") : t("Saqlash")}
        </Button>
      </div>
    </form>
  );
}
