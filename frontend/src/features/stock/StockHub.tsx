"use client";

import { usePathname } from "next/navigation";
import { WarehouseDocsView } from "@/features/warehouse-docs/WarehouseDocsView";
import { useT } from "@/shared/i18n/I18nProvider";
import { SectionTabs } from "@/shared/ui/Page";
import { StockView } from "./StockView";

export function StockHub({ initialWarehouse, initialLow }: { initialWarehouse?: string; initialLow?: boolean }) {
  const path = usePathname();
  const t = useT();
  const docs = path.startsWith("/dashboard/warehouse-docs");
  return (
    <div>
      <SectionTabs
        label={t("Qoldiq va harakat")}
        tabs={[
          { href: "/dashboard/stock", label: t("Qoldiq va harakat"), active: !docs },
          { href: "/dashboard/warehouse-docs", label: t("Ombor hujjatlari"), active: docs },
        ]}
      />
      {docs ? <WarehouseDocsView /> : <StockView initialWarehouse={initialWarehouse} initialLow={initialLow} />}
    </div>
  );
}
