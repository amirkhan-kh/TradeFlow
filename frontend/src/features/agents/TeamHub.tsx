"use client";

import { usePathname } from "next/navigation";
import { VisitsView } from "@/features/visits/VisitsView";
import { useT } from "@/shared/i18n/I18nProvider";
import { SectionTabs } from "@/shared/ui/Page";
import { AgentsView } from "./AgentsView";

export function TeamHub() {
  const path = usePathname();
  const t = useT();
  const visits = path.startsWith("/dashboard/visits");
  return (
    <div>
      <SectionTabs
        label={t("Savdo jamoasi")}
        tabs={[
          { href: "/dashboard/agents", label: t("Savdo jamoasi"), active: !visits },
          { href: "/dashboard/visits", label: t("Tashriflar"), active: visits },
        ]}
      />
      {visits ? <VisitsView /> : <AgentsView />}
    </div>
  );
}
