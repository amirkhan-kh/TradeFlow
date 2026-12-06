import { pool } from "../../core/db.js";
import type { PageQuery } from "../../core/http.js";

export interface PartnerInput {
  name: string;
  legal_name: string | null;
  inn: string | null;
  phone: string | null;
  address: string | null;
  active: boolean;
}

export async function list({ page, limit, q, active }: PageQuery & { active?: boolean }) {
  const where = `WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%' OR legal_name ILIKE '%' || $1 || '%' OR inn ILIKE '%' || $1 || '%' OR phone ILIKE '%' || $1 || '%')
    AND ($2::boolean IS NULL OR active = $2)`;
  const params = [q || null, active ?? null];
  const [items, count] = await Promise.all([
    pool.query(`SELECT * FROM partners ${where} ORDER BY name LIMIT $3 OFFSET $4`, [...params, limit, (page - 1) * limit]),
    pool.query(`SELECT COUNT(*) FROM partners ${where}`, params),
  ]);
  return { items: items.rows, total: Number(count.rows[0].count), page, limit };
}

export async function get(id: number) {
  const { rows } = await pool.query(`SELECT * FROM partners WHERE id=$1`, [id]);
  return rows[0] ?? null;
}

export async function insert(input: PartnerInput) {
  const { rows } = await pool.query(
    `INSERT INTO partners (name, legal_name, inn, phone, address, active) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [input.name, input.legal_name, input.inn, input.phone, input.address, input.active],
  );
  return rows[0];
}

export async function update(id: number, input: PartnerInput) {
  const { rows } = await pool.query(
    `UPDATE partners SET name=$2, legal_name=$3, inn=$4, phone=$5, address=$6, active=$7 WHERE id=$1 RETURNING *`,
    [id, input.name, input.legal_name, input.inn, input.phone, input.address, input.active],
  );
  return rows[0] ?? null;
}
