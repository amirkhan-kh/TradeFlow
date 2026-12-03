"use client";

import { useState } from "react";
import { useT } from "@/shared/i18n/I18nProvider";
import { api } from "@/shared/lib/api";
import { useApi } from "@/shared/lib/useApi";
import { Button } from "@/shared/ui/Button";
import { SearchSelect } from "@/shared/ui/SearchSelect";
import { Alert, Empty, ErrorState, Loading } from "@/shared/ui/States";

interface LinkRow {
  id: number;
  client_id: number;
  client_name: string;
  code: string;
  chat_id: string | null;
  linked_at: string | null;
}

export function TelegramLinks({ integrationId }: { integrationId: number }) {
  const t = useT();
  const links = useApi<{ items: LinkRow[] }>(`/integrations/${integrationId}/telegram`);
  const [client, setClient] = useState<{ id: number; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function issue() {
    if (!client) return;
    setBusy(true);
    setError(undefined);
    try {
      await api(`/integrations/${integrationId}/telegram/codes`, { method: "POST", json: { client_id: client.id } });
      setClient(null);
      links.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="grid gap-3">
      <h3 className="text-sm font-bold text-ink-900">{t("Savdo nuqtalari")}</h3>
      <p className="text-xs text-ink-500">{t("Kod berilganda shu yerda ko'rinadi. Nuqta botga /start KOD yuboradi.")}</p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <SearchSelect
            path="/clients"
            value={client}
            onChange={setClient}
            display={(item) => item.name}
            placeholder={t("Savdo nuqtasini tanlang")}
            aria-label={t("Savdo nuqtasini tanlang")}
          />
        </div>
        <Button type="button" size="sm" onClick={issue} disabled={!client || busy}>
          {t("Kod berish")}
        </Button>
      </div>
      {error && <Alert>{error}</Alert>}
      {links.error ? (
        <ErrorState message={links.error} onRetry={links.reload} />
      ) : links.loading && !links.data ? (
        <Loading />
      ) : !links.data?.items.length ? (
        <Empty title={t("Hali savdo nuqtasi ulanmagan")} hint={t("Kod berilganda shu yerda ko'rinadi. Nuqta botga /start KOD yuboradi.")} />
      ) : (
        <ul className="divide-y divide-ink-100 rounded-xl ring-1 ring-ink-200">
          {links.data.items.map((row) => (
            <li key={row.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-ink-800">{row.client_name}</p>
                <p className="text-xs text-ink-500">{row.linked_at ? t("Chat ulangan") : t("Kod kutilmoqda")}</p>
              </div>
              <code className="rounded-lg bg-ink-50 px-2 py-1 text-xs font-semibold tracking-wide text-ink-800 ring-1 ring-ink-200">{row.code}</code>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
