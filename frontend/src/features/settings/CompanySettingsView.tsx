"use client";

import { useEffect, useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { useApi } from "@/shared/lib/useApi";
import { Button } from "@/shared/ui/Button";
import { Field, Input } from "@/shared/ui/Field";
import { PageHeader } from "@/shared/ui/Page";
import { Alert, ErrorState, Loading } from "@/shared/ui/States";

interface Company {
  id: number;
  legal_name: string;
  brand_name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  region_text: string | null;
  director: string | null;
  bank_details: string | null;
  inn: string | null;
  updated_at: string;
}

export function CompanySettingsView() {
  const t = useT();
  const { data, error, loading, reload } = useApi<Company>("/settings/company");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [draft, setDraft] = useState<Partial<Company> | null>(null);

  useEffect(() => {
    if (data) setDraft(data);
  }, [data]);

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if ((loading && !data) || !draft) return <Loading />;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setSaving(true);
    setFormError(undefined);
    setSaved(false);
    try {
      const next = await api<Company>("/settings/company", {
        method: "PATCH",
        json: {
          legal_name: f.legal_name,
          brand_name: f.brand_name,
          phone: f.phone || undefined,
          email: f.email || undefined,
          address: f.address || undefined,
          region_text: f.region_text || undefined,
          director: f.director || undefined,
          bank_details: f.bank_details || undefined,
          inn: f.inn || undefined,
        },
      });
      setDraft(next);
      setSaved(true);
      reload();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="animate-rise">
      <PageHeader title={t("Kompaniya profili")} description={t("Yuridik ma'lumotlar, bank rekvizitlari va aloqa")} />
      <form onSubmit={onSubmit} className="card mx-auto max-w-3xl space-y-5 p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("Yuridik nomi")} className="sm:col-span-2">
            <Input name="legal_name" required defaultValue={draft.legal_name ?? ""} />
          </Field>
          <Field label={t("Brend nomi")}>
            <Input name="brand_name" required defaultValue={draft.brand_name ?? ""} />
          </Field>
          <Field label={t("INN (STIR)")}>
            <Input name="inn" inputMode="numeric" pattern="\d{9}|\d{14}" placeholder={t("9 yoki 14 ta raqam")} defaultValue={draft.inn ?? ""} />
          </Field>
          <Field label={t("Direktor")}>
            <Input name="director" defaultValue={draft.director ?? ""} />
          </Field>
          <Field label={t("Telefon")}>
            <Input name="phone" type="tel" placeholder="+998 …" defaultValue={draft.phone ?? ""} />
          </Field>
          <Field label={t("Email")}>
            <Input name="email" type="email" defaultValue={draft.email ?? ""} />
          </Field>
          <Field label={t("Hudud")}>
            <Input name="region_text" defaultValue={draft.region_text ?? ""} placeholder={t("Toshkent")} />
          </Field>
          <Field label={t("Manzil")} className="sm:col-span-2">
            <Input name="address" defaultValue={draft.address ?? ""} />
          </Field>
          <Field label={t("Bank rekvizitlari")} className="sm:col-span-2">
            <textarea
              name="bank_details"
              rows={4}
              defaultValue={draft.bank_details ?? ""}
              className="w-full rounded-xl border border-ink-200 bg-white px-3 py-2 text-sm text-ink-900 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
            />
          </Field>
        </div>
        {formError && <Alert>{formError}</Alert>}
        {saved && !formError && (
          <p role="status" className="rounded-xl bg-brand-50 px-3 py-2.5 text-sm font-medium text-brand-800 ring-1 ring-brand-200">
            {t("Saqlandi")}
          </p>
        )}
        <Button type="submit" disabled={saving}>
          {t("Saqlash")}
        </Button>
      </form>
    </div>
  );
}
