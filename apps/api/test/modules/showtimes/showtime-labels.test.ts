import { readShowtimeLabels, requiredLabel } from '#/modules/showtimes/showtime-labels.js';
import type { Tx } from '#/database/database.service.js';
import { expect, it, vi } from 'vitest';

it.each(['room', 'version', 'layout'])('reports a missing %s with its screening id', (kind) => {
  expect(() => requiredLabel(new Map<string, string>(), 'missing', kind, 'screening-42')).toThrow(
    `Missing ${kind} missing for screening screening-42`,
  );
});
it('fetches each unique room and version once on the supplied transaction', async () => {
  const tx = {} as Tx;
  const venues = vi.fn(async () => new Map());
  const films = vi.fn(async () => new Map());
  await readShowtimeLabels(
    tx,
    [
      { roomId: 'a', movieVersionId: 'one' },
      { roomId: 'a', movieVersionId: 'two' },
      { roomId: 'b', movieVersionId: 'two' },
    ],
    { venues: { venues }, films: { films } },
  );
  expect(venues).toHaveBeenCalledExactlyOnceWith(tx, ['a', 'b']);
  expect(films).toHaveBeenCalledExactlyOnceWith(tx, ['one', 'two']);
});
