import { pool } from "../../core/db.js";

/** One offline sync payload for the signed-in agent or manager. No writes. */
export async function catalog(user: { id: number; role: string }) {
  const agentOnly = user.role === "agent";
  const clients = await pool.query(
    `SELECT c.id, c.name, c.region, c.phone, c.address, c.balance, c.credit_limit, c.price_list_id, c.agent_id
     FROM clients c
     WHERE ($1::boolean IS NOT TRUE OR c.agent_id = $2)
     ORDER BY c.name`,
    [agentOnly, user.id],
  );
  const products = await pool.query(
    `SELECT p.id, p.sku, p.name, p.unit, p.price AS base_price,
       COALESCE(u.factor, 1)::int AS factor
     FROM products p
     LEFT JOIN units u ON u.name = p.unit
     WHERE p.active
     ORDER BY p.name`,
  );
  const listIds = [...new Set(clients.rows.map((row) => row.price_list_id).filter((id): id is number => id != null))];
  const prices =
    listIds.length === 0
      ? { rows: [] as { list_id: number; product_id: number; price: number }[] }
      : await pool.query<{ list_id: number; product_id: number; price: number }>(
          `SELECT list_id, product_id, price FROM prices WHERE list_id = ANY($1::int[])`,
          [listIds],
        );
  const bonuses = await pool.query(
    `SELECT id, name, kind, product_id, min_qty, bonus_product_id, bonus_qty, discount_pct
     FROM bonuses WHERE active ORDER BY product_id, min_qty DESC, id`,
  );
  const units = await pool.query(`SELECT id, name, factor FROM units WHERE active ORDER BY name`);
  const stock = await pool.query(
    `SELECT s.warehouse_id, w.name AS warehouse_name, s.product_id,
       GREATEST(s.quantity - s.reserved, 0)::int AS available
     FROM stock s
     JOIN warehouses w ON w.id = s.warehouse_id AND w.active
     JOIN products p ON p.id = s.product_id AND p.active
     WHERE s.quantity > s.reserved
     ORDER BY w.name, s.product_id`,
  );
  const now = await pool.query<{ now: Date }>(`SELECT now() AS now`);
  return {
    clients: clients.rows,
    products: products.rows,
    prices: prices.rows,
    bonuses: bonuses.rows,
    units: units.rows,
    stock: stock.rows,
    server_time: now.rows[0].now,
  };
}
