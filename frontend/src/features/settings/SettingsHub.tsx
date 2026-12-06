"use client";

import { usePathname } from "next/navigation";
import { BonusesView } from "@/features/bonuses/BonusesView";
import { CatalogsView } from "@/features/catalogs/CatalogsView";
import { PartnersView } from "@/features/partners/PartnersView";
import { PriceListsView } from "@/features/price-lists/PriceListsView";
import { TerritoriesView } from "@/features/territories/TerritoriesView";
import { useT } from "@/shared/i18n/I18nProvider";
import { SectionTabs } from "@/shared/ui/Page";
import { CompanySettingsView } from "./CompanySettingsView";

export type SettingsTab = "company" | "territories" | "catalogs" | "prices" | "bonuses" | "partners";

export function SettingsHub({ tab: forced }: { tab?: SettingsTab }) {
  const path = usePathname();
  const t = useT();
  const tab =
    forced ??
    (path.startsWith("/dashboard/settings/territories")
      ? "territories"
      : path.startsWith("/dashboard/settings/catalogs")
        ? "catalogs"
        : path.startsWith("/dashboard/settings/prices")
          ? "prices"
          : path.startsWith("/dashboard/settings/bonuses")
            ? "bonuses"
            : path.startsWith("/dashboard/settings/partners")
              ? "partners"
              : "company");
  return (
    <div>
      <SectionTabs
        label={t("Sozlamalar")}
        tabs={[
          { href: "/dashboard/settings", label: t("Kompaniya"), active: tab === "company" },
          { href: "/dashboard/settings/territories", label: t("Hududlar"), active: tab === "territories" },
          { href: "/dashboard/settings/catalogs", label: t("Kataloglar"), active: tab === "catalogs" },
          { href: "/dashboard/settings/prices", label: t("Narx turlari"), active: tab === "prices" },
          { href: "/dashboard/settings/bonuses", label: t("Bonuslar"), active: tab === "bonuses" },
          { href: "/dashboard/settings/partners", label: t("Hamkorlar"), active: tab === "partners" },
        ]}
      />
      {tab === "territories" && <TerritoriesView />}
      {tab === "catalogs" && <CatalogsView />}
      {tab === "prices" && <PriceListsView />}
      {tab === "bonuses" && <BonusesView />}
      {tab === "partners" && <PartnersView />}
      {tab === "company" && <CompanySettingsView />}
    </div>
  );
}
