"use client";

import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { api } from "@/shared/lib/api";
import { currency, fmtMoney } from "@/shared/lib/format";
import { Button } from "@/shared/ui/Button";
import { Field, Input, Select, Textarea } from "@/shared/ui/Field";
import { SearchSelect } from "@/shared/ui/SearchSelect";
import { Alert } from "@/shared/ui/States";

const MANUAL: Record<string, MsgKey> = { cash: "Naqd", card: "Karta", transfer: "Bank o'tkazmasi" };

export function SupplierPayForm({ supplierId, onDone }: { supplierId?: number; onDone: () => void }) {
  const t = useT();
  const [supplier, setSupplier] = useState<{ id: number; name: string; balance: number } | null>(null);
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const id = supplierId ?? supplier?.id;
    if (!id) {
      setError(t("Yetkazuvchi tanlang"));
      return;
    }
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setSaving(true);
    setError(undefined);
    try {
      await api(`/suppliers/${id}/payments`, {
        method: "POST",
        json: { amount: f.amount, method: f.method, note: f.note || undefined },
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {!supplierId && (
        <Field label={t("Yetkazuvchi")}>
          <SearchSelect
            path="/suppliers"
            params={{ active: "true" }}
            name="supplier_id"
            required
            value={supplier}
            onChange={setSupplier}
            display={(row) => row.name}
            hint={(row) => t("Qarz {sum}", { sum: fmtMoney(row.balance) })}
          />
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Summa, {cur}", { cur: currency() })}>
          <Input name="amount" type="number" min={1} step="0.01" required />
        </Field>
        <Field label={t("To'lov turi")}>
          <Select name="method" defaultValue="cash">
            {Object.entries(MANUAL).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label={t("Izoh")}>
        <Textarea name="note" />
      </Field>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" className="w-full" disabled={saving}>
        {t("To'lovni yozish")}
      </Button>
    </form>
  );
}
