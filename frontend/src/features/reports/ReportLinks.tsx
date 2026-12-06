"use client";

import { useT } from "@/shared/i18n/I18nProvider";
import type { MsgKey } from "@/shared/i18n/messages";
import { ButtonLink } from "@/shared/ui/Button";

const LINKS: { href: string; label: MsgKey }[] = [
  { href: "/dashboard/reports", label: "Ombor hisobotlari" },
  { href: "/dashboard/reports/debts", label: "Qarz hisoboti" },
  { href: "/dashboard/reports/sales", label: "Sotuv hisoboti" },
  { href: "/dashboard/reports/rfm", label: "RFM" },
  { href: "/dashboard/reports/builder", label: "Hisobot konstruktori" },
];

export function ReportLinks({ current }: { current: string }) {
  const t = useT();
  return (
    <div className="mb-4 flex flex-wrap gap-2">
      {LINKS.map((link) => (
        <ButtonLink
          key={link.href}
          href={link.href}
          size="sm"
          variant={link.href === current ? "primary" : "secondary"}
          aria-current={link.href === current ? "page" : undefined}
        >
          {t(link.label)}
        </ButtonLink>
      ))}
    </div>
  );
}
