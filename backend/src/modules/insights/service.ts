import { phrase, type Lang } from "../../core/i18n.js";
import { INSIGHTS, type InsightKey } from "./messages.js";
import * as repo from "./repository.js";

type Severity = "high" | "medium" | "low";

export type InsightAction =
  | {
      type: "create_audit";
      label: string;
      warehouse_id: number;
      auditor_id?: number | null;
    }
  | {
      type: "assign_courier";
      label: string;
      delivery_id: number;
      courier_id: number;
    }
  | {
      type: "draft_trip";
      label: string;
      delivery_ids: number[];
      courier_id: number;
      warehouse_id: number | null;
    }
  | {
      type: "plan_visit";
      label: string;
      client_id: number;
      agent_id: number;
    }
  | {
      type: "record_payment";
      label: string;
      client_id: number;
      amount: number;
      method: "cash";
    }
  | {
      type: "transfer_stock";
      label: string;
      product_id: number;
      from_warehouse_id: number;
      to_warehouse_id: number;
      quantity: number;
    }
  | {
      type: "restock_failed";
      label: string;
      delivery_id: number;
    };

export type LogisticsProposal = Extract<InsightAction, { type: "assign_courier" | "draft_trip" }> & { detail: string };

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
  const [
    cover,
    expiring,
    slow,
    mins,
    overlimit,
    topDebt,
    staleDebt,
    collection,
    stale,
    stuck,
    pending,
    variance,
    dormant,
    pace,
    monthly,
    late,
    lateRows,
    failedRows,
    suggestedAuditor,
    freeLate,
    courierLoads,
  ] = await Promise.all([
    repo.stockCover(),
    repo.expiring(),
    repo.slowStock(),
    repo.belowMinStock(),
    repo.overlimit({ limit: 8 }),
    repo.topDebtors({ limit: 8 }),
    repo.staleDebtors({ limit: 8 }),
    repo.collection(),
    repo.staleWarehouses(),
    repo.stuckAudits(),
    repo.pendingApproval(),
    repo.auditVariance(),
    repo.dormantClients({ limit: 12 }),
    repo.agentPace(),
    repo.monthlyRevenue(),
    repo.lateDeliveries(),
    repo.lateDeliveryRows({ limit: 8 }),
    repo.failedDeliveryRows({ limit: 5 }),
    repo.leastBusyAuditor(),
    repo.freeLateDeliveries(12),
    repo.courierLoads(),
  ]);

  const coverPicked = cover
    .map((c) => ({ ...c, left: c.available / c.daily }))
    .filter((c) => c.left < 10)
    .sort((a, b) => a.left - b.left)
    .slice(0, 5);
  const coverKeys = new Set(coverPicked.map((c) => `${c.product_id}-${c.warehouse_name}`));
  const minPicked = mins.filter((m) => !coverKeys.has(`${m.product_id}-${m.warehouse_name}`)).slice(0, 5);
  const spare = await repo.spareFor([...new Set([...coverPicked, ...minPicked].map((row) => row.product_id))]);
  const stock: Finding[] = coverPicked.map((c) => ({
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
      action: transferAction(c, spare, Math.max(0, c.daily * 21 - c.available), t),
    }));
  for (const e of expiring.slice(0, 8)) {
    stock.push({
      key: `stock-exp-${e.name}-${e.warehouse_name}-${e.expires_at}`,
      severity: "medium",
      title: days(e.expires_at) >= 0 ? t("{name}: muddati o'tgan", { name: e.name }) : t("{name}: muddati {n} kunda tugaydi", { name: e.name, n: -days(e.expires_at) }),
      detail: t("{warehouse}: {n} dona. Aksiya yoki qaytarishni rejalashtiring.", { warehouse: e.warehouse_name, n: e.units }),
      href: "/dashboard/products",
      action: null,
    });
  }
  for (const s of slow.slice(0, 8)) {
    const daily = Number(s.daily);
    const dead = daily <= 0;
    const left = dead ? null : Number(s.available) / daily;
    const lastLabel = s.last_out
      ? `${Math.max(0, days(s.last_out))} kun oldin`
      : "chiqim yo'q";
    stock.push({
      key: `stock-slow-${s.name}-${s.warehouse_name}`,
      severity: (dead ? "medium" : "low") as Severity,
      title: dead
        ? t("{name} ({warehouse}): o'lik zaxira", { name: s.name, warehouse: s.warehouse_name })
        : t("{name} ({warehouse}): sekin aylanadi ({n} kunlik zaxira)", {
            name: s.name,
            warehouse: s.warehouse_name,
            n: Math.floor(left ?? 0),
          }),
      detail: dead
        ? t("Qoldiq {qty} dona, 30 kunda chiqim yo'q. Aksiya yoki ko'chirishni ko'rib chiqing.", { qty: s.available })
        : t("Qoldiq {qty} dona, kuniga ~{daily}. Oxirgi chiqim: {last}.", {
            qty: s.available,
            daily: daily.toFixed(1),
            last: lastLabel,
          }),
      href: "/dashboard/stock",
      action: null,
    });
  }
  for (const m of minPicked) {
    stock.push({
      key: `stock-min-${m.product_id}-${m.warehouse_name}`,
      severity: "medium",
      title: t("{name} ({warehouse}): min stock dan past", { name: m.name, warehouse: m.warehouse_name }),
      detail: t("Qoldiq {qty} dona, min stock {min}. To'ldirish kerak.", { qty: m.available, min: m.min_stock }),
      href: "/dashboard/stock?low=true",
      action: transferAction(m, spare, Math.max(0, Number(m.min_stock) - Number(m.available)), t),
    });
  }

  const rate = collection.sold > 0 ? (collection.collected / collection.sold) * 100 : 100;
  const finance: Finding[] = overlimit.map((c) => ({
    key: `fin-over-${c.id}`,
    severity: "high" as Severity,
    title: t("{name} kredit limitidan oshdi", { name: c.name }),
    detail: t("Qarz {debt} so'm, limit {limit} so'm (oshgan {over}). Yangi yuklashni to'xtating va undiruvchi yuboring.", {
      debt: fmt(c.balance),
      limit: fmt(c.credit_limit),
      over: fmt(Math.max(0, Number(c.balance) - Number(c.credit_limit))),
    }),
    href: `/dashboard/clients?status=overlimit`,
    action: collectAction(c, t),
  }));
  const overIds = new Set(overlimit.map((c) => c.id));
  for (const d of staleDebt.slice(0, 8)) {
    finance.push({
      key: `fin-stale-${d.id}`,
      severity: (Number(d.balance) > Number(d.credit_limit) && d.credit_limit > 0 ? "high" : "medium") as Severity,
      title: t("{name}: 30+ kun to'lov yo'q", { name: d.name }),
      detail: d.last_payment
        ? t("Qarz {debt} so'm. Oxirgi to'lov {n} kun oldin ({region}).", {
            debt: fmt(d.balance),
            n: days(d.last_payment),
            region: d.region ?? "—",
          })
        : t("Qarz {debt} so'm. Hech qachon to'lov qilinmagan ({region}).", {
            debt: fmt(d.balance),
            region: d.region ?? "—",
          }),
      href: "/dashboard/clients?status=debt",
      action: collectAction(d, t),
    });
  }
  for (const d of topDebt.slice(0, 5)) {
    if (overIds.has(d.id) || staleDebt.some((s) => s.id === d.id)) continue;
    finance.push({
      key: `fin-debt-${d.id}`,
      severity: "low" as Severity,
      title: t("{name}: yirik debitorlik", { name: d.name }),
      detail: t("Qarz {debt} so'm, limit {limit} so'm ({region}).", {
        debt: fmt(d.balance),
        limit: fmt(d.credit_limit),
        region: d.region ?? "—",
      }),
      href: "/dashboard/clients?status=debt",
      action: collectAction(d, t),
    });
  }
  finance.push({
    key: "fin-collection",
    severity: rate < 70 ? "high" : rate < 90 ? "medium" : "low",
    title: t("30 kunlik undirish darajasi: {rate}%", { rate: rate.toFixed(0) }),
    detail: t("Sotildi {sold} so'm, undirildi {collected} so'm. Debitorlik {recv} so'm, limitdan oshganlar: {n}.", {
      sold: fmt(collection.sold),
      collected: fmt(collection.collected),
      recv: fmt(collection.receivables),
      n: collection.overlimit_count,
    }),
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
        detail: t("Reja {plan} so'm, bajarildi {done}% (kutilgan {expected}%). Yetishmayotgan {gap} so'm.", {
          plan: fmt(a.plan),
          done: ((a.revenue / a.plan) * 100).toFixed(0),
          expected: (expectedShare * 100).toFixed(0),
          gap: fmt(Math.max(0, Number(a.plan) - Number(a.revenue))),
        }),
        href: "/dashboard/agents",
        action: null,
      })),
    ...pace
      .filter((a) => a.plan > 0 && a.revenue / a.plan >= expectedShare * 1.15)
      .slice(0, 3)
      .map((a) => ({
        key: `sales-pace-top-${a.full_name}`,
        severity: "low" as Severity,
        title: t("{name} rejadan oldinda", { name: a.full_name }),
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
        ? t("{agent} · {region} — tashrif rejalashtiring yoki aksiya taklif qiling.", {
            agent: c.agent_name,
            region: c.region || "—",
          })
        : t("Agent biriktirilmagan · {region} — tashrif rejalashtiring yoki aksiya taklif qiling.", {
            region: c.region || "—",
          }),
      href: "/dashboard/clients",
      action: c.agent_id
        ? {
            type: "plan_visit" as const,
            label: t("Tashrif rejalashtirish"),
            client_id: c.id,
            agent_id: c.agent_id,
          }
        : null,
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

  const logisticsPlan = buildLogisticsActions(freeLate, courierLoads, t);
  const logistics: Finding[] = [];
  if (late[0].count > 0) {
    logistics.push({
      key: "log-late",
      severity: "high",
      title: t("{n} ta yetkazish kechikmoqda", { n: late[0].count }),
      detail: t("Rejalashtirilgan sanadan o'tib ketgan. Kuryerlarni qayta taqsimlang."),
      href: "/dashboard/deliveries?status=pending",
      action: logisticsPlan.draft,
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
  for (const d of lateRows) {
    const lateDays = Number(d.days_late);
    logistics.push({
      key: `log-late-row-${d.id}`,
      severity: (lateDays >= 2 ? "high" : "medium") as Severity,
      title: t("{client}: buyurtma {order} kechikmoqda ({n} kun)", {
        client: d.client_name,
        order: d.order_number,
        n: lateDays,
      }),
      detail: t("Kuryer: {courier} · holat: {status} · reja: {date}.", {
        courier: d.courier_name ?? "—",
        status: d.status,
        date: d.scheduled_at,
      }),
      href: `/dashboard/deliveries?status=${d.status}`,
      action: logisticsPlan.byDelivery.get(Number(d.id)) ?? null,
    });
  }
  for (const d of failedRows) {
    logistics.push({
      key: `log-failed-row-${d.id}`,
      severity: "medium" as Severity,
      title: t("{client}: buyurtma {order} muvaffaqiyatsiz", {
        client: d.client_name,
        order: d.order_number,
      }),
      detail: d.note
        ? t("Kuryer: {courier} · sabab: {note}.", {
            courier: d.courier_name ?? "—",
            note: d.note,
          })
        : t("Kuryer: {courier} · sabab ko'rsatilmagan.", {
            courier: d.courier_name ?? "—",
          }),
      href: "/dashboard/deliveries?status=failed",
      action:
        d.order_status === "shipped" && d.order_type === "sale"
          ? { type: "restock_failed" as const, label: t("Omborga qaytarish"), delivery_id: d.id }
          : null,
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

function pickCourier(loads: { id: number }[], exclude?: number | null) {
  const skip = exclude == null ? null : Number(exclude);
  return loads.find((c) => c.id !== skip)?.id ?? null;
}

function sharedWarehouse(rows: { warehouse_id: number }[]) {
  const ids = new Set(rows.map((d) => Number(d.warehouse_id)));
  return ids.size === 1 ? Number(rows[0].warehouse_id) : null;
}

function buildLogisticsActions(
  freeLate: Awaited<ReturnType<typeof repo.freeLateDeliveries>>,
  loads: { id: number }[],
  t: (key: InsightKey, vars?: Record<string, string | number>) => string,
) {
  const draftCourier = pickCourier(loads);
  const draft: InsightAction | null =
    freeLate.length > 0 && draftCourier != null
      ? {
          type: "draft_trip",
          label: t("Qoralama reys"),
          delivery_ids: freeLate.map((d) => Number(d.id)),
          courier_id: draftCourier,
          warehouse_id: sharedWarehouse(freeLate),
        }
      : null;
  const byDelivery = new Map<number, InsightAction>();
  for (const d of freeLate) {
    const courierId = pickCourier(loads, d.courier_id);
    if (courierId == null) continue;
    byDelivery.set(Number(d.id), {
      type: "assign_courier",
      label: t("Kuryer biriktirish"),
      delivery_id: Number(d.id),
      courier_id: courierId,
    });
  }
  return { draft, byDelivery };
}

function transferAction(
  row: { product_id: number; warehouse_id: number },
  spare: { product_id: number; warehouse_id: number; warehouse_name: string; available: number }[],
  need: number,
  t: (key: InsightKey, vars?: Record<string, string | number>) => string,
): InsightAction | null {
  const source = spare
    .filter((item) => item.product_id === row.product_id && item.warehouse_id !== row.warehouse_id && Number(item.available) >= 1)
    .sort((a, b) => Number(b.available) - Number(a.available))[0];
  if (!source) return null;
  const quantity = Math.min(Math.floor(need), Math.floor(Number(source.available)));
  if (quantity < 1) return null;
  return {
    type: "transfer_stock",
    label: t("{warehouse} dan ko'chirish", { warehouse: source.warehouse_name }),
    product_id: row.product_id,
    from_warehouse_id: source.warehouse_id,
    to_warehouse_id: row.warehouse_id,
    quantity,
  };
}

function collectAction(
  client: { id: number; balance: number | string },
  t: (key: InsightKey, vars?: Record<string, string | number>) => string,
): InsightAction | null {
  const debt = Number(client.balance);
  if (!(debt > 0)) return null;
  return {
    type: "record_payment",
    label: t("To'lov yozish"),
    client_id: client.id,
    amount: debt,
    method: "cash",
  };
}

/** Dormant clients the assistant may offer. The chat does not write; the UI confirms. */
export async function salesProposals(lang: Lang): Promise<(Extract<InsightAction, { type: "plan_visit" }> & { detail: string })[]> {
  const t = (key: InsightKey, vars?: Record<string, string | number>) => phrase(INSIGHTS, lang, key, vars);
  const rows = await repo.dormantClients({ limit: 5 });
  return rows.flatMap((c) => {
    if (c.agent_id == null) return [];
    return [{
      type: "plan_visit" as const,
      label: t("Tashrif rejalashtirish"),
      client_id: c.id,
      agent_id: c.agent_id,
      detail: t("{name} {n} kundan beri buyurtma bermadi", { name: c.name, n: days(c.last_order) }),
    }];
  });
}

/** Proposals the assistant shows. The chat does not write; the UI confirms via POST /insights/actions. */
export async function logisticsProposals(lang: Lang): Promise<LogisticsProposal[]> {
  const t = (key: InsightKey, vars?: Record<string, string | number>) => phrase(INSIGHTS, lang, key, vars);
  const [freeLate, loads] = await Promise.all([repo.freeLateDeliveries(12), repo.courierLoads()]);
  const plan = buildLogisticsActions(freeLate, loads, t);
  const out: LogisticsProposal[] = [];
  if (plan.draft) {
    out.push({
      ...plan.draft,
      detail: t("{n} ta kechikkan yetkazishdan qoralama reys", { n: plan.draft.delivery_ids.length }),
    });
  }
  for (const d of freeLate.slice(0, 5)) {
    const action = plan.byDelivery.get(Number(d.id));
    if (!action || action.type !== "assign_courier") continue;
    out.push({
      ...action,
      detail: t("{client}: buyurtma {order}", { client: d.client_name, order: d.order_number }),
    });
  }
  return out;
}
