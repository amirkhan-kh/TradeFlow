import { pool } from "../../core/db.js";

export interface CompanyInput {
  legal_name: string;
  brand_name: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  region_text?: string | null;
  director?: string | null;
  bank_details?: string | null;
  inn?: string | null;
}

export async function getCompany() {
  const { rows } = await pool.query(`SELECT * FROM company_profile WHERE id = 1`);
  return rows[0];
}

export async function updateCompany(input: CompanyInput) {
  const { rows } = await pool.query(
    `UPDATE company_profile SET
       legal_name=$1, brand_name=$2, phone=$3, email=$4, address=$5,
       region_text=$6, director=$7, bank_details=$8, inn=$9, updated_at=now()
     WHERE id=1 RETURNING *`,
    [
      input.legal_name,
      input.brand_name,
      input.phone || null,
      input.email || null,
      input.address || null,
      input.region_text || null,
      input.director || null,
      input.bank_details || null,
      input.inn || null,
    ],
  );
  return rows[0];
}
