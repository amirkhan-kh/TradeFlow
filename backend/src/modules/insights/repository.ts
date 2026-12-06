import { pool } from "../../core/db.js";

const rows = async <T>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[];

export type StockFilter = { warehouse?: string | null; limit?: number };

function clampLimit(n: number | undefined, fallback: number, max = 30) {
  if (n == null || !Number.isFinite(n)) return fallback;
  return Math.min(Math.max(Math.trunc(n), 1), max);
}

export const stockCover = (f: StockFilter = {}) =>
  rows<{ product_id: number; name: string; warehouse_id: number; warehouse_name: string; available: number; daily: number; min_stock: number }>(
    `
    WITH o AS (
      SELECT product_id, warehouse_id, SUM(quantity) AS out_30 FROM stock_movements
      WHERE type = 'out' AND created_at >= now() - interval '30 days'
      GROUP BY product_id, warehouse_id HAVING SUM(quantity) > 0
    )
    SELECT p.id AS product_id, p.name, w.id AS warehouse_id, w.name AS warehouse_name, (s.quantity - s.reserved) AS available,
      o.out_30 / 30.0 AS daily, p.min_stock
    FROM o JOIN stock s ON s.product_id = o.product_id AND s.warehouse_id = o.warehouse_id
    JOIN products p ON p.id = s.product_id JOIN warehouses w ON w.id = s.warehouse_id
    WHERE ($1::text IS NULL OR w.name ILIKE '%' || $1 || '%')
    ORDER BY (s.quantity - s.reserved) / NULLIF(o.out_30 / 30.0, 0) ASC NULLS FIRST
    LIMIT $2`,
    [f.warehouse ?? null, clampLimit(f.limit, 200, 200)],
  );

/** Product+warehouse rows past expiry window; default LIMIT 15. */
export const expiring = (f: StockFilter = {}) =>
  rows<{ name: string; warehouse_name: string; expires_at: string; units: number }>(
    `
    SELECT p.name, w.name AS warehouse_name, p.expires_at, s.quantity::int AS units
    FROM products p
    JOIN stock s ON s.product_id = p.id
    JOIN warehouses w ON w.id = s.warehouse_id
    WHERE p.expires_at IS NOT NULL AND p.expires_at <= current_date + 45 AND s.quantity > 0
      AND ($1::text IS NULL OR w.name ILIKE '%' || $1 || '%')
    ORDER BY p.expires_at, w.name
    LIMIT $2`,
    [f.warehouse ?? null, clampLimit(f.limit, 15)],
  );

/** Slow / dead stock: on hand, but no out in 30d or ≥60 days of cover. */
export const slowStock = (f: StockFilter = {}) =>
  rows<{ name: string; warehouse_name: string; available: number; daily: number; last_out: string | null }>(
    `
    WITH o AS (
      SELECT product_id, warehouse_id,
        SUM(quantity) FILTER (WHERE created_at >= now() - interval '30 days') AS out_30,
        MAX(created_at) AS last_out
      FROM stock_movements WHERE type = 'out'
      GROUP BY product_id, warehouse_id
    )
    SELECT p.name, w.name AS warehouse_name, (s.quantity - s.reserved) AS available,
      COALESCE(o.out_30, 0) / 30.0 AS daily, o.last_out
    FROM stock s
    JOIN products p ON p.id = s.product_id
    JOIN warehouses w ON w.id = s.warehouse_id
    LEFT JOIN o ON o.product_id = s.product_id AND o.warehouse_id = s.warehouse_id
    WHERE (s.quantity - s.reserved) > 0
      AND (
        COALESCE(o.out_30, 0) = 0
        OR (s.quantity - s.reserved) / NULLIF(o.out_30 / 30.0, 0) >= 60
      )
      AND ($1::text IS NULL OR w.name ILIKE '%' || $1 || '%')
    ORDER BY COALESCE(o.out_30, 0) ASC, (s.quantity - s.reserved) DESC
    LIMIT $2`,
    [f.warehouse ?? null, clampLimit(f.limit, 15)],
  );

/** Available qty at or below products.min_stock (min_stock > 0). */
export const belowMinStock = (f: StockFilter = {}) =>
  rows<{ product_id: number; name: string; warehouse_id: number; warehouse_name: string; available: number; min_stock: number }>(
    `
    SELECT p.id AS product_id, p.name, w.id AS warehouse_id, w.name AS warehouse_name,
      (s.quantity - s.reserved) AS available, p.min_stock
    FROM stock s
    JOIN products p ON p.id = s.product_id
    JOIN warehouses w ON w.id = s.warehouse_id
    WHERE p.min_stock > 0 AND (s.quantity - s.reserved) <= p.min_stock
      AND ($1::text IS NULL OR w.name ILIKE '%' || $1 || '%')
    ORDER BY (s.quantity - s.reserved)::float / GREATEST(p.min_stock, 1) ASC
    LIMIT $2`,
    [f.warehouse ?? null, clampLimit(f.limit, 15)],
  );

/** Free stock of these products in active warehouses. Used to offer one transfer. */
export const spareFor = (productIds: number[]) =>
  productIds.length === 0
    ? Promise.resolve([] as { product_id: number; warehouse_id: number; warehouse_name: string; available: number }[])
    : rows<{ product_id: number; warehouse_id: number; warehouse_name: string; available: number }>(
        `
        SELECT s.product_id, s.warehouse_id, w.name AS warehouse_name, (s.quantity - s.reserved) AS available
        FROM stock s
        JOIN warehouses w ON w.id = s.warehouse_id AND w.active
        WHERE s.product_id = ANY($1::int[]) AND (s.quantity - s.reserved) > 0`,
        [productIds],
      );

export type FinanceFilter = { client?: string | null; region?: string | null; limit?: number };

export const overlimit = (f: FinanceFilter = {}) =>
  rows<{ id: number; name: string; region: string | null; balance: number; credit_limit: number; agent_name: string | null }>(
    `
    SELECT c.id, c.name, c.region, c.balance, c.credit_limit, u.full_name AS agent_name
    FROM clients c LEFT JOIN users u ON u.id = c.agent_id
    WHERE c.credit_limit > 0 AND c.balance > c.credit_limit
      AND ($1::text IS NULL OR c.name ILIKE '%' || $1 || '%')
      AND ($2::text IS NULL OR c.region ILIKE '%' || $2 || '%')
    ORDER BY c.balance - c.credit_limit DESC
    LIMIT $3`,
    [f.client ?? null, f.region ?? null, clampLimit(f.limit, 15)],
  );

/** Largest open receivables (balance > 0), any credit status. */
export const topDebtors = (f: FinanceFilter = {}) =>
  rows<{ id: number; name: string; region: string | null; balance: number; credit_limit: number; agent_name: string | null }>(
    `
    SELECT c.id, c.name, c.region, c.balance, c.credit_limit, u.full_name AS agent_name
    FROM clients c LEFT JOIN users u ON u.id = c.agent_id
    WHERE c.balance > 0
      AND ($1::text IS NULL OR c.name ILIKE '%' || $1 || '%')
      AND ($2::text IS NULL OR c.region ILIKE '%' || $2 || '%')
    ORDER BY c.balance DESC
    LIMIT $3`,
    [f.client ?? null, f.region ?? null, clampLimit(f.limit, 15)],
  );

/** Debtors with no payment in 30+ days (or never paid). */
export const staleDebtors = (f: FinanceFilter = {}) =>
  rows<{
    id: number;
    name: string;
    region: string | null;
    balance: number;
    credit_limit: number;
    last_payment: string | null;
    agent_name: string | null;
  }>(
    `
    SELECT c.id, c.name, c.region, c.balance, c.credit_limit,
      MAX(p.created_at) AS last_payment, u.full_name AS agent_name
    FROM clients c
    LEFT JOIN payments p ON p.client_id = c.id
    LEFT JOIN users u ON u.id = c.agent_id
    WHERE c.balance > 0
      AND ($1::text IS NULL OR c.name ILIKE '%' || $1 || '%')
      AND ($2::text IS NULL OR c.region ILIKE '%' || $2 || '%')
    GROUP BY c.id, u.full_name
    HAVING MAX(p.created_at) IS NULL OR MAX(p.created_at) < now() - interval '30 days'
    ORDER BY c.balance DESC
    LIMIT $3`,
    [f.client ?? null, f.region ?? null, clampLimit(f.limit, 15)],
  );

export const collection = async () =>
  (
    await rows<{ sold: number; collected: number; receivables: number; overlimit_count: number }>(`
    SELECT
      (SELECT COALESCE(SUM(total),0) FROM orders WHERE status IN ('shipped','delivered') AND created_at >= now() - interval '30 days') AS sold,
      (SELECT COALESCE(SUM(amount),0) FROM payments WHERE created_at >= now() - interval '30 days') AS collected,
      (SELECT COALESCE(SUM(balance),0) FROM clients WHERE balance > 0) AS receivables,
      (SELECT COUNT(*)::int FROM clients WHERE credit_limit > 0 AND balance > credit_limit) AS overlimit_count`)
  )[0];

/** Active warehouses overdue for a stock-take, excluding those that already have an open audit. */
export const staleWarehouses = () =>
  rows<{ id: number; name: string; last_audit: string | null }>(`
    SELECT w.id, w.name, MAX(a.created_at) AS last_audit
    FROM warehouses w LEFT JOIN audits a ON a.warehouse_id = w.id
    WHERE w.active
      AND NOT EXISTS (
        SELECT 1 FROM audits o WHERE o.warehouse_id = w.id AND o.status = 'in_progress'
      )
    GROUP BY w.id
    HAVING MAX(a.created_at) IS NULL OR MAX(a.created_at) < now() - interval '30 days'
    ORDER BY MAX(a.created_at) NULLS FIRST, w.id DESC
    LIMIT 8`);

/** in_progress audits older than 3 days — resume, do not create another. */
export const stuckAudits = () =>
  rows<{ id: number; number: string; warehouse_name: string; created_at: string }>(`
    SELECT a.id, a.number, w.name AS warehouse_name, a.created_at
    FROM audits a JOIN warehouses w ON w.id = a.warehouse_id
    WHERE a.status = 'in_progress' AND a.created_at < now() - interval '3 days'
    ORDER BY a.created_at LIMIT 8`);

/** Completed audits waiting for manager approve. */
export const pendingApproval = () =>
  rows<{ id: number; number: string; warehouse_name: string; created_at: string }>(`
    SELECT a.id, a.number, w.name AS warehouse_name, a.created_at
    FROM audits a JOIN warehouses w ON w.id = a.warehouse_id
    WHERE a.status = 'completed'
    ORDER BY a.created_at LIMIT 8`);

export const auditVariance = () =>
  rows<{ id: number; number: string; warehouse_name: string; variance: number }>(`
    SELECT a.id, a.number, w.name AS warehouse_name,
      SUM((i.counted - i.expected) * p.cost) AS variance
    FROM audits a JOIN warehouses w ON w.id = a.warehouse_id
    JOIN audit_items i ON i.audit_id = a.id JOIN products p ON p.id = i.product_id
    WHERE i.counted IS NOT NULL AND a.created_at >= now() - interval '60 days'
    GROUP BY a.id, w.name HAVING ABS(SUM((i.counted - i.expected) * p.cost)) > 0
    ORDER BY ABS(SUM((i.counted - i.expected) * p.cost)) DESC LIMIT 3`);

/** Active auditor with the fewest open audits (for create_audit suggestion). */
export const leastBusyAuditor = async () => {
  const list = await rows<{ id: number }>(`
    SELECT u.id
    FROM users u
    LEFT JOIN audits a ON a.auditor_id = u.id AND a.status = 'in_progress'
    WHERE u.role = 'auditor' AND u.active
    GROUP BY u.id
    ORDER BY COUNT(a.id), u.id
    LIMIT 1`);
  return list[0]?.id ?? null;
};

export type SalesFilter = { agent?: string | null; region?: string | null; limit?: number };

export const dormantClients = (f: SalesFilter = {}) =>
  rows<{ id: number; name: string; region: string; last_order: string; agent_id: number | null; agent_name: string | null }>(
    `
    SELECT c.id, c.name, c.region, MAX(o.created_at) AS last_order, c.agent_id, u.full_name AS agent_name
    FROM clients c
    JOIN orders o ON o.client_id = c.id
    LEFT JOIN users u ON u.id = c.agent_id
    WHERE ($1::text IS NULL OR u.full_name ILIKE '%' || $1 || '%')
      AND ($2::text IS NULL OR c.region ILIKE '%' || $2 || '%')
    GROUP BY c.id, u.full_name
    HAVING MAX(o.created_at) < now() - interval '21 days'
    ORDER BY MAX(o.created_at)
    LIMIT $3`,
    [f.agent ?? null, f.region ?? null, clampLimit(f.limit, 15)],
  );

export const agentPace = (f: SalesFilter = {}) =>
  rows<{ full_name: string; plan: number; revenue: number }>(
    `
    SELECT u.full_name, u.monthly_plan AS plan,
      COALESCE((SELECT SUM(total) FROM orders o WHERE o.agent_id = u.id AND o.status IN ('shipped','delivered')
        AND o.created_at >= date_trunc('month', now())), 0) AS revenue
    FROM users u
    WHERE u.role = 'agent' AND u.active AND u.monthly_plan > 0
      AND ($1::text IS NULL OR u.full_name ILIKE '%' || $1 || '%')
    ORDER BY u.full_name
    LIMIT $2`,
    [f.agent ?? null, clampLimit(f.limit, 30, 30)],
  );

/** Last 6 closed months; set include_mtd to also append current month. */
export const monthlyRevenue = (opts: { include_mtd?: boolean } = {}) =>
  rows<{ month: string; revenue: number; mtd: boolean }>(
    `
    SELECT to_char(m, 'YYYY-MM') AS month, COALESCE(SUM(o.total), 0) AS revenue,
      (m = date_trunc('month', now())) AS mtd
    FROM generate_series(
      date_trunc('month', now()) - interval '6 months',
      CASE WHEN $1::boolean THEN date_trunc('month', now())
           ELSE date_trunc('month', now()) - interval '1 month' END,
      interval '1 month'
    ) m
    LEFT JOIN orders o ON date_trunc('month', o.created_at) = m AND o.status IN ('shipped','delivered')
    GROUP BY m
    ORDER BY m`,
    [opts.include_mtd === true],
  );

export const lateDeliveries = () =>
  rows<{ count: number; failed: number; open_total: number; delivered_today: number; delivered_month: number }>(`
    SELECT
      COUNT(*) FILTER (WHERE status IN ('pending','on_route') AND scheduled_at < current_date) AS count,
      COUNT(*) FILTER (WHERE status = 'failed') AS failed,
      COUNT(*) FILTER (WHERE status IN ('pending','on_route')) AS open_total,
      COUNT(*) FILTER (WHERE status = 'delivered' AND delivered_at >= date_trunc('day', now())) AS delivered_today,
      COUNT(*) FILTER (WHERE status = 'delivered' AND delivered_at >= date_trunc('month', now())) AS delivered_month
    FROM deliveries`);

export type LogisticsFilter = { courier?: string | null; status?: string | null; limit?: number };

const OPEN_STATUSES = new Set(["pending", "on_route"]);

/** Late open deliveries: pending/on_route with scheduled_at before today. */
export const lateDeliveryRows = (f: LogisticsFilter = {}) => {
  const status = f.status && OPEN_STATUSES.has(f.status) ? f.status : null;
  return rows<{
    id: number;
    order_number: string;
    client_name: string;
    courier_name: string | null;
    status: string;
    scheduled_at: string;
    days_late: number;
  }>(
    `
    SELECT d.id, o.number AS order_number, c.name AS client_name, u.full_name AS courier_name,
      d.status, d.scheduled_at::text,
      (current_date - d.scheduled_at)::int AS days_late
    FROM deliveries d
    JOIN orders o ON o.id = d.order_id
    JOIN clients c ON c.id = o.client_id
    LEFT JOIN users u ON u.id = d.courier_id
    WHERE d.status IN ('pending','on_route') AND d.scheduled_at < current_date
      AND ($1::text IS NULL OR u.full_name ILIKE '%' || $1 || '%')
      AND ($2::text IS NULL OR d.status = $2)
    ORDER BY d.scheduled_at ASC, d.id ASC
    LIMIT $3`,
    [f.courier ?? null, status, clampLimit(f.limit, 15)],
  );
};

/** Failed deliveries with optional courier filter. */
export const failedDeliveryRows = (f: LogisticsFilter = {}) =>
  rows<{
    id: number;
    order_id: number;
    order_number: string;
    order_status: string;
    order_type: string;
    client_name: string;
    courier_name: string | null;
    note: string | null;
    scheduled_at: string;
    updated_at: string | null;
  }>(
    `
    SELECT d.id, o.id AS order_id, o.number AS order_number, o.status AS order_status, o.type AS order_type,
      c.name AS client_name, u.full_name AS courier_name,
      d.note, d.scheduled_at::text, d.delivered_at::text AS updated_at
    FROM deliveries d
    JOIN orders o ON o.id = d.order_id
    JOIN clients c ON c.id = o.client_id
    LEFT JOIN users u ON u.id = d.courier_id
    WHERE d.status = 'failed'
      AND ($1::text IS NULL OR u.full_name ILIKE '%' || $1 || '%')
    ORDER BY d.scheduled_at DESC, d.id DESC
    LIMIT $2`,
    [f.courier ?? null, clampLimit(f.limit, 15)],
  );

/** Late open deliveries that are not already on a draft or on-route trip. */
export const freeLateDeliveries = (limit = 12) =>
  rows<{
    id: number;
    courier_id: number | null;
    status: string;
    warehouse_id: number;
    client_name: string;
    order_number: string;
  }>(
    `
    SELECT d.id, d.courier_id, d.status, o.warehouse_id, c.name AS client_name, o.number AS order_number
    FROM deliveries d
    JOIN orders o ON o.id = d.order_id
    JOIN clients c ON c.id = o.client_id
    WHERE d.status IN ('pending','on_route')
      AND d.scheduled_at < current_date
      AND NOT EXISTS (
        SELECT 1 FROM trip_stops s
        JOIN trips t ON t.id = s.trip_id
        WHERE s.delivery_id = d.id AND t.status IN ('draft','on_route')
      )
    ORDER BY d.scheduled_at ASC, d.id ASC
    LIMIT $1`,
    [clampLimit(limit, 12, 12)],
  );

/** Active couriers, lightest open load first. */
export const courierLoads = () =>
  rows<{ id: number; open_count: number }>(`
    SELECT u.id, COUNT(d.id)::int AS open_count
    FROM users u
    LEFT JOIN deliveries d ON d.courier_id = u.id AND d.status IN ('pending','on_route')
    WHERE u.role = 'courier' AND u.active
    GROUP BY u.id
    ORDER BY COUNT(d.id), u.id`);

export async function leastBusyCourier(excludeId?: number | null) {
  const loads = await courierLoads();
  const skip = excludeId == null ? null : Number(excludeId);
  return loads.find((c) => c.id !== skip)?.id ?? null;
}

/** Open load (pending+on_route) per courier, heaviest first. Unassigned counted as «biriktirilmagan». */
export const courierOpenLoad = (f: LogisticsFilter = {}) => {
  const status = f.status && OPEN_STATUSES.has(f.status) ? f.status : null;
  return rows<{ courier_name: string; open_count: number; pending: number; on_route: number }>(
    `
    SELECT COALESCE(u.full_name, 'biriktirilmagan') AS courier_name,
      COUNT(*)::int AS open_count,
      COUNT(*) FILTER (WHERE d.status = 'pending')::int AS pending,
      COUNT(*) FILTER (WHERE d.status = 'on_route')::int AS on_route
    FROM deliveries d
    LEFT JOIN users u ON u.id = d.courier_id
    WHERE d.status IN ('pending','on_route')
      AND ($1::text IS NULL OR COALESCE(u.full_name, 'biriktirilmagan') ILIKE '%' || $1 || '%')
      AND ($2::text IS NULL OR d.status = $2)
    GROUP BY u.full_name
    ORDER BY COUNT(*) DESC, courier_name ASC
    LIMIT $3`,
    [f.courier ?? null, status, clampLimit(f.limit, 15)],
  );
};
