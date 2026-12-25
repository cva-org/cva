import { ConcessionsModule } from '#/modules/concessions/concessions.module.js';
import { cinemaRow } from '../movies/support/catalog.js';
import { useCatalogApp } from '../movies/support/catalog-app.js';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, expect, it, vi } from 'vitest';

const catalogApp = useCatalogApp(ConcessionsModule);
const { db, app, adminBearer } = catalogApp;

let adminToken: string;

beforeEach(async () => {
  adminToken = await adminBearer();
});

it('records one creation when two identical PUTs race on a new offering', async () => {
  const cinema = cinemaRow();
  const concessionId = randomUUID();
  await db('cinemas').insert(cinema);
  await db('concessions').insert({ id: concessionId, code: 'DEMO', name: 'Popcorn', price: 50000 });
  const put = () =>
    Promise.resolve(
      request(app)
        .put(`/api/v1/admin/cinemas/${cinema.id}/concessions/${concessionId}`)
        .set('authorization', adminToken)
        .send({ active: true, priceOverride: 0 }),
    );

  const blocker = await catalogApp.database.pool.connect();
  await blocker.query('BEGIN');
  await blocker.query('LOCK TABLE api.cinema_concessions IN SHARE MODE');
  const responses = Promise.all([put(), put()]);
  try {
    // Hold the first insert until both writers are waiting in this test schema.
    await vi.waitFor(
      async () => {
        const { rows: writers } = await blocker.query(
          `SELECT pid FROM pg_locks WHERE relation = 'api.cinemas'::regclass
           AND mode = 'RowShareLock' AND cardinality(pg_blocking_pids(pid)) > 0`,
        );
        expect(writers).toHaveLength(2);
      },
      { timeout: 3000, interval: 20 },
    );
  } finally {
    await blocker.query('ROLLBACK');
    blocker.release();
  }
  expect((await responses).map((r) => r.status)).toEqual([200, 200]);
  expect(await db('cinema_concessions').where({}).rows()).toMatchObject([{ price_override: 0 }]);
  expect(
    await db('audit_logs')
      .where({ target_key: `${cinema.id}:${concessionId}` })
      .rows(),
  ).toMatchObject([{ action: 'cinema_concession.create' }]);
});
