import type { Pool } from 'pg';

/** Fixed ids, so other seeds can refer to these cinemas. */
const CINEMAS = [
  {
    id: '6f0b6f0e-5d0c-4f5e-9a51-2f8f4a0c1001',
    name: 'CVA Sài Gòn',
    slug: 'cva-sai-gon',
    streetAddress: '12 Nguyễn Huệ',
    ward: 'Sài Gòn',
    province: 'TP. Hồ Chí Minh',
  },
  {
    id: '6f0b6f0e-5d0c-4f5e-9a51-2f8f4a0c1002',
    name: 'CVA Hà Nội',
    slug: 'cva-ha-noi',
    streetAddress: '24 Tràng Tiền',
    ward: 'Hoàn Kiếm',
    province: 'Hà Nội',
  },
] as const;

/** Adds the demo cinemas that are missing. Existing rows keep the changes made to them. */
export async function seedCinemas(pool: Pool): Promise<void> {
  for (const { id, name, slug, streetAddress, ward, province } of CINEMAS) {
    await pool.query(
      `INSERT INTO api.cinemas (id, name, slug, street_address, ward, province, status)
       VALUES ($1, $2, $3, $4, $5, $6, 'active')
       ON CONFLICT DO NOTHING`,
      [id, name, slug, streetAddress, ward, province],
    );
  }
}
