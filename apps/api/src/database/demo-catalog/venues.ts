import type { PoolClient } from 'pg';
import { insertNew, insertRows, seedId } from './seed-rows.js';

/** Demo staff and manager work here. Found by id, since an admin can change the slug. */
export const DEMO_CINEMA_ID = seedId('cinema:saigon');

const CINEMAS = [
  ['saigon', 'Sài Gòn', '12 Nguyễn Huệ', 'Sài Gòn', 'TP. Hồ Chí Minh'],
  ['hanoi', 'Hà Nội', '24 Tràng Tiền', 'Hoàn Kiếm', 'Hà Nội'],
  ['danang', 'Đà Nẵng', '36 Bạch Đằng', 'Hải Châu', 'Đà Nẵng'],
].map(([code, name, street_address, ward, province]) => ({
  id: seedId(`cinema:${code}`),
  name: `Cinova ${name}`,
  slug: `cinova-${code}`,
  street_address,
  ward,
  province,
  status: 'active',
}));

const ROOMS = CINEMAS.flatMap(({ id: cinema_id }) =>
  ['A', 'B', 'C'].map((code) => ({
    id: seedId(cinema_id + code),
    cinema_id,
    name: `Phòng ${code}`,
    code,
    supports_3d: code === 'B',
    experiences: code === 'C' ? ['IMAX'] : ['STANDARD'],
    status: 'active',
  })),
);
export const ROOM_IDS = ROOMS.map((room) => room.id);

/** A tenth of real prices, to keep test payments small. */
const SEAT_PRICES = { STANDARD: 7_500, COUPLE: 15_000 };
const CONCESSIONS = [
  ['DR-DEMO-COLA', 'drink', 'Coca-Cola', 3_000, '1 ly Coca-Cola mát lạnh.'],
  ['FD-DEMO-POPCORN', 'food', 'Bắp caramel', 4_500, '1 phần bắp rang giòn phủ caramel.'],
  ['CB-DEMO-SOLO', 'combo', 'Combo Solo', 7_900, '1 bắp caramel vừa và 1 ly Coca-Cola.'],
  ['CB-DEMO-COUPLE', 'combo', 'Combo Couple', 14_900, '1 bắp caramel lớn và 2 ly Coca-Cola.'],
  ['CB-DEMO-FREE', 'combo', 'Combo khuyến mãi', 5_000, '1 bắp caramel nhỏ và 1 ly Coca-Cola.'],
].map(([code, type, name, price, description]) => ({ code, type, name, price, description }));
const FREE_COMBO = 'CB-DEMO-FREE';

/** Cinemas with their rooms, seats, prices and concessions, each created once with its cinema. */
export async function seedVenues(client: PoolClient, today: string) {
  const types = await client.query('SELECT 1 FROM api.seat_types WHERE code = ANY ($1)', [
    Object.keys(SEAT_PRICES),
  ]);
  if (types.rows.length < Object.keys(SEAT_PRICES).length) {
    console.log('Demo cinemas skipped: they need the STANDARD and COUPLE seat types');
    return;
  }
  const cinemas = await insertNew(client, 'cinemas', CINEMAS);
  if (!cinemas.size) return;
  const rooms = ROOMS.filter((room) => cinemas.has(room.cinema_id));
  await insertRows(client, 'rooms', rooms);
  const layouts = rooms.map((room) => ({
    id: seedId(`${room.id}:layout`),
    room_id: room.id,
    version: 1,
    grid_rows: room.code === 'C' ? 10 : 8,
    grid_cols: 13,
    status: 'published',
    published_at: new Date(),
  }));
  await insertRows(client, 'room_layouts', layouts);
  await insertRows(client, 'seats', layouts.flatMap(seats));
  for (const id of cinemas) await seedPrices(client, id, today);
  await seedConcessions(client, cinemas);
}

/** Two banks of six cells with a central aisle; the last row has couple seats. */
function seats({ id: layout_id, grid_rows }: { id: string; grid_rows: number }) {
  return Array.from({ length: grid_rows }, (_, y) => {
    const couple = y === grid_rows - 1;
    const cells = couple ? [0, 2, 4, 7, 9, 11] : [0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12];
    return cells.map((x, i) => ({
      layout_id,
      row_label: String.fromCharCode(65 + y),
      column_number: i + 1,
      x,
      y,
      seat_type_code: couple ? 'COUPLE' : 'STANDARD',
    }));
  }).flat();
}

async function seedPrices(client: PoolClient, cinema_id: string, valid_from: string) {
  const price_list_id = seedId(`prices:${cinema_id}`);
  await insertRows(client, 'price_lists', [
    {
      id: price_list_id,
      cinema_id,
      name: 'Giá vé Cinova',
      valid_from,
    },
  ]);
  await insertRows(
    client,
    'seat_prices',
    Object.entries(SEAT_PRICES).map(([seat_type_code, amount]) => ({
      price_list_id,
      seat_type_code,
      amount,
    })),
  );
  await insertRows(client, 'dimension_surcharges', [
    { price_list_id, dimension: '3D', amount: 2_000 },
  ]);
  await insertRows(client, 'experience_surcharges', [
    { price_list_id, experience: 'IMAX', amount: 4_500 },
  ]);
  await insertRows(
    client,
    'weekday_surcharges',
    [6, 7].map((weekday) => ({ price_list_id, weekday, amount: 1_000 })),
  );
}

/** The free combo is sold in one cinema only, to test a zero price. */
async function seedConcessions(client: PoolClient, cinemas: ReadonlySet<string>) {
  await insertRows(client, 'concessions', CONCESSIONS);
  const { rows: products } = await client.query<{ id: string; code: string }>(
    'SELECT id, code FROM api.concessions WHERE code = ANY ($1)',
    [CONCESSIONS.map((item) => item.code)],
  );
  await insertRows(
    client,
    'cinema_concessions',
    [...cinemas].flatMap((cinema_id) =>
      products
        .filter(({ code }) => code !== FREE_COMBO || cinema_id === DEMO_CINEMA_ID)
        .map(({ id, code }) => ({
          cinema_id,
          concession_id: id,
          price_override: code === FREE_COMBO ? 0 : null,
        })),
    ),
  );
}
