import { phrase, type Lang } from "../../core/i18n.js";
import { HttpError } from "../../core/http.js";
import * as audits from "../audits/service.js";
import { INSIGHTS, type InsightKey } from "./messages.js";
import * as repo from "./repository.js";

type Severity = "high" | "medium" | "low";

export type InsightAction = {
  type: "create_audit";
  label: string;
  warehouse_id: number;
  auditor_id?: number | null;
};

interface Finding {
  key: string;
  severity: Severity;
  title: string;
  detail: string;
  href: string;
  action: InsightAction | null;
}
interface Agent {
  key: "stock" | "finance" | "audit" | "sales" | "logistics";
  name: string;
  role: string;
  findings: Finding[];
}

const fmt = (n: number) => Math.round(n).toLocaleString("ru-RU").replace(/,/g, " ");
const days = (d: string) => Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000);

/** Linear trend over closed months → next month estimate. */
function forecast(values: number[]): number {
  const n = values.length;
  if (n < 2) return values[0] ?? 0;
  const xMean = (n - 1) / 2;
  const yMean = values.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  values.forEach((y, x) => {
    num += (x - xMean) * (y - yMean);
    den += (x - xMean) ** 2;
  });
  return Math.max(0, yMean + (num / den) * (n - xMean));
}

export async function run(lang: Lang) {
  const t = (key: InsightKey, vars?: Record<string, string | number>) => phrase(INSIGHTS, lang, key, vars);
  const [cover, expiring, overlimit, collection, stale, stuck, pending, variance, dormant, pace, monthly, late, suggestedAuditor] =
    await Promise.all([
      repo.stockCover(),
      repo.expiring(),
      repo.overlimit(),
      repo.collection(),
      repo.staleWarehouses(),
      repo.stuckAudits(),
      repo.pendingApproval(),
      repo.auditVariance(),
      repo.dormantClients(),
      repo.agentPace(),
      repo.monthlyRevenue(),
      repo.lateDeliveries(),
      repo.leastBusyAuditor(),
    ]);

  const stock: Finding[] = cover
    .map((c) => ({ ...c, left: c.available / c.daily }))
    .filter((c) => c.left < 10)
    .sort((a, b) => a.left - b.left)
    .slice(0, 5)
    .map((c) => ({
      key: `stock-cover-${c.product_id}-${c.warehouse_name}`,
      severity: (c.left < 4 ? "high" : "medium") as Severity,
      title: c.left < 1 ? t("{name} — zaxira 1 kunga ham yetmaydi", { name: c.name }) : t("{name} — {n} kunlik zaxira", { name: c.name, n: Math.floor(c.left) }),
      detail: t("{warehouse}: {qty} dona qoldi, kuniga ~{daily} sotiladi. Tavsiya: {order} dona buyurtma bering.", {
        warehouse: c.warehouse_name,
        qty: c.available,
        daily: c.daily.toFixed(1),
        order: fmt(Math.max(0, c.daily * 21 - c.available)),
      }),
      href: "/dashboard/stock?low=true",
      action: null,
    }));
  for (const e of expiring) {
    stock.push({
      key: `stock-exp-${e.name}-${e.expires_at}`,
      severity: "medium",
      title: days(e.expires_at) >= 0 ? t("{name}: muddati o'tgan", { name: e.name }) : t("{name}: muddati {n} kunda tugaydi", { name: e.name, n: -days(e.expires_at) }),
      detail: t("{n} dona omborda. Aksiya yoki qaytarishni rejalashtiring.", { n: e.units }),
      href: "/dashboard/products",
      action: null,
    });
  }

  const rate = collection.sold > 0 ? (collection.collected / collection.sold) * 100 : 100;
  const finance: Finding[] = overlimit.map((c) => ({
    key: `fin-over-${c.id}`,
    severity: "high" as Severity,
    title: t("{name} kredit limitidan oshdi", { name: c.name }),
    detail: t("Qarz {debt} so'm, limit {limit} so'm. Yangi yuklashni to'xtating va undiruvchi yuboring.", { debt: fmt(c.balance), limit: fmt(c.credit_limit) }),
    href: `/dashboard/clients?status=overlimit`,
    action: null,
  }));
  finance.push({
    key: "fin-collection",
    severity: rate < 70 ? "high" : rate < 90 ? "medium" : "low",
    title: t("30 kunlik undirish darajasi: {rate}%", { rate: rate.toFixed(0) }),
    detail: t("Sotildi {sold} so'm, undirildi {collected} so'm.", { sold: fmt(collection.sold), collected: fmt(collection.collected) }),
    href: "/dashboard/finance",
    action: null,
  });

  const startLabel = t("Auditni boshlash");
  const audit: Finding[] = [
    ...stale.map((w) => ({
      key: `audit-stale-${w.id}`,
      severity: (w.last_audit ? "medium" : "high") as Severity,
      title: t("{name}: audit kerak", { name: w.name }),
      detail: w.last_audit ? t("Oxirgi audit {n} kun oldin o'tkazilgan.", { n: days(w.last_audit) }) : t("Bu omborda hali audit o'tkazilmagan."),
      href: "/dashboard/audits",
      action: {
        type: "create_audit" as const,
        label: startLabel,
        warehouse_id: w.id,
        auditor_id: suggestedAuditor,
      },
    })),
    ...stuck.map((a) => ({
      key: `audit-stuck-${a.id}`,
      severity: "high" as Severity,
      title: t("{number} ({warehouse}): audit {n} kundan beri ochiq", {
        number: a.number,
        warehouse: a.warehouse_name,
        n: days(a.created_at),
      }),
      detail: t("Hisoblashni yakunlang yoki auditorni almashtiring."),
      href: `/dashboard/audits/${a.id}`,
      action: null,
    })),
    ...pending.map((a) => ({
      key: `audit-pending-${a.id}`,
      severity: "medium" as Severity,
      title: t("{number} ({warehouse}): tasdiq kutmoqda", { number: a.number, warehouse: a.warehouse_name }),
      detail: t("Yakunlangan auditni ko'rib chiqing va tasdiqlang."),
      href: `/dashboard/audits/${a.id}`,
      action: null,
    })),
    ...variance.map((v) => ({
      key: `audit-var-${v.id}`,
      severity: (Math.abs(v.variance) > 1_000_000 ? "high" : "medium") as Severity,
      title: t("{number} ({warehouse}) farq: {sum} so'm", { number: v.number, warehouse: v.warehouse_name, sum: fmt(v.variance) }),
      detail: v.variance < 0 ? t("Kamomad aniqlangan — mas'ul shaxs bilan tushuntirish xati oling.") : t("Ortiqcha tovar — kirim hujjatlarini tekshiring."),
      href: `/dashboard/audits/${v.id}`,
      action: null,
    })),
  ];

  const dayOfMonth = new Date().getDate();
  const daysInMonth = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  const expectedShare = dayOfMonth / daysInMonth;
  const sales: Finding[] = [
    ...pace
      .filter((a) => a.revenue / a.plan < expectedShare * 0.85)
      .map((a) => ({
        key: `sales-pace-${a.full_name}`,
        severity: "medium" as Severity,
        title: t("{name} rejadan ortda", { name: a.full_name }),
        detail: t("Reja {plan} so'm, bajarildi {done}% (kutilgan {expected}%).", {
          plan: fmt(a.plan),
          done: ((a.revenue / a.plan) * 100).toFixed(0),
          expected: (expectedShare * 100).toFixed(0),
        }),
        href: "/dashboard/agents",
        action: null,
      })),
    ...dormant.map((c) => ({
      key: `sales-dormant-${c.id}`,
      severity: "low" as Severity,
      title: t("{name} {n} kundan beri buyurtma bermadi", { name: c.name, n: days(c.last_order) }),
      detail: c.agent_name
        ? t("{agent} — tashrif rejalashtiring yoki aksiya taklif qiling.", { agent: c.agent_name })
        : t("Agent biriktirilmagan — tashrif rejalashtiring yoki aksiya taklif qiling."),
      href: "/dashboard/clients",
      action: null,
    })),
  ];
  const next = forecast(monthly.map((m) => m.revenue));
  sales.unshift({
    key: "sales-forecast",
    severity: "low",
    title: t("Keyingi oy prognozi: {sum} so'm", { sum: fmt(next) }),
    detail: t("So'nggi 6 oylik sotuv trendi asosida hisoblandi."),
    href: "/dashboard",
    action: null,
  });

  const logistics: Finding[] = [];
  if (late[0].count > 0) {
    logistics.push({
      key: "log-late",
      severity: "high",
      title: t("{n} ta yetkazish kechikmoqda", { n: late[0].count }),
      detail: t("Rejalashtirilgan sanadan o'tib ketgan. Kuryerlarni qayta taqsimlang."),
      href: "/dashboard/deliveries?status=pending",
      action: null,
    });
  }
  if (late[0].failed > 0) {
    logistics.push({
      key: "log-failed",
      severity: "medium",
      title: t("{n} ta yetkazish muvaffaqiyatsiz", { n: late[0].failed }),
      detail: t("Sabablarni aniqlang va qayta yetkazishni rejalashtiring."),
      href: "/dashboard/deliveries?status=failed",
      action: null,
    });
  }

  const agents: Agent[] = [
    { key: "stock", name: t("Ombor agenti"), role: t("Zaxira, tugash prognozi va yaroqlilik muddati"), findings: stock },
    { key: "finance", name: t("Moliya agenti"), role: t("Debitorlik, kredit limiti va undirish"), findings: finance },
    { key: "audit", name: t("Audit agenti"), role: t("Inventarizatsiya jadvali va kamomadlar"), findings: audit },
    { key: "sales", name: t("Sotuv agenti"), role: t("Reja bajarilishi, faol bo'lmagan mijozlar, prognoz"), findings: sales },
    { key: "logistics", name: t("Logistika agenti"), role: t("Yetkazish muddatlari va kuryerlar"), findings: logistics },
  ];
  return { generated_at: new Date().toISOString(), forecast_next_month: next, agents };
}

/** One write-path from an insight finding. Audit agent: create_audit. */
export async function applyAction(
  input: { agent: "audit"; type: "create_audit"; warehouse_id: number; auditor_id?: number | null },
  userId: number,
) {
  if (input.agent !== "audit" || input.type !== "create_audit") {
    throw new HttpError(422, "Ma'lumotlar noto'g'ri");
  }
  let auditorId = input.auditor_id ?? null;
  if (auditorId == null) auditorId = await repo.leastBusyAuditor();
  const audit = await audits.create(
    { warehouse_id: input.warehouse_id, auditor_id: auditorId, note: "Aqlli agent: inventarizatsiya" },
    userId,
  );
  return { audit, href: `/dashboard/audits/${audit.id}` };
}
