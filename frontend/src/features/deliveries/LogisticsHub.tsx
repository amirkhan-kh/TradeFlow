"use client";

import { usePathname } from "next/navigation";
import { GpsView } from "@/features/gps/GpsView";
import { TripsView } from "@/features/trips/TripsView";
import { useT } from "@/shared/i18n/I18nProvider";
import { SectionTabs } from "@/shared/ui/Page";
import { DeliveriesView } from "./DeliveriesView";

export function LogisticsHub({ initialStatus }: { initialStatus?: string }) {
  const path = usePathname();
  const t = useT();
  const tab = path.startsWith("/dashboard/trips") ? "trips" : path.startsWith("/dashboard/gps") ? "gps" : "deliveries";
  return (
    <div>
      <SectionTabs
        label={t("Logistika")}
        tabs={[
          { href: "/dashboard/deliveries", label: t("Yetkazib berish"), active: tab === "deliveries" },
          { href: "/dashboard/trips", label: t("Reyslar"), active: tab === "trips" },
          { href: "/dashboard/gps", label: t("GPS"), active: tab === "gps" },
        ]}
      />
      {tab === "trips" ? <TripsView /> : tab === "gps" ? <GpsView /> : <DeliveriesView initialStatus={initialStatus} />}
    </div>
  );
}
