import { Injectable } from '@nestjs/common';
import { scopeToCinema } from '#/common/auth/cinema-scope.js';
import { databaseNow, type DatabaseClock } from '#/database/clock.js';
import { Database } from '#/database/database.service.js';
import type { Operator } from '#/modules/audit-logs/audit-logs.model.js';
import { diffChanges } from '#/modules/audit-logs/diff-changes.js';
import { BatchAuditWriter } from '#/modules/audit-logs/ports/batch-audit-writer.js';
import { ShowtimeBookings } from './ports/showtime-bookings.js';
import {
  ScreeningFailures,
  ShowtimeException,
  orderedRows,
  singleScreening,
} from './showtimes.errors.js';
import type { Showtime } from './showtimes.model.js';
import { ShowtimesRepository } from './showtimes.repository.js';

export type CancelInput = { reason: string; note: string | null };

const AUDIT_FIELDS = [
  'status',
  'cancelReason',
  'cancelNote',
  'cancelledAt',
] as const satisfies readonly (keyof Showtime)[];

/**
 * Cancels a published screening before it starts. The row, its layout and its history stay; the
 * room exclusion only covers screenings that are not cancelled, so the slot frees itself.
 */
@Injectable()
export class ShowtimeCancellationService {
  /** Tests replace it to stand on a time boundary. */
  clock: DatabaseClock = databaseNow;

  constructor(
    private readonly db: Database,
    private readonly repo: ShowtimesRepository,
    private readonly audit: BatchAuditWriter,
    private readonly bookings: ShowtimeBookings,
  ) {}

  async cancel(id: string, input: CancelInput, operator: Operator) {
    const show = await singleScreening(this.cancelMany([id], input, operator));
    return { show, now: await this.clock(this.db.client) };
  }

  cancelMany(ids: string[], input: CancelInput, { auth, actor }: Operator) {
    return this.db.transaction(async (tx) => {
      const failures = new ScreeningFailures(ids);
      const locked = await this.repo.byIds(tx, ids, scopeToCinema(auth), true);
      failures.requireIds(locked);
      const now = await this.clock(tx);
      const claims = await this.bookings.claimsMany(tx, ids);
      const started = new ShowtimeException(
        'SHOWTIME.ALREADY_STARTED',
        'The screening has already started',
      );
      ids.forEach((id, index) => {
        const show = locked.get(id)!;
        const claim = claims.get(id);
        if (show.status !== 'published')
          failures.add(
            index,
            new ShowtimeException(
              'SHOWTIME.INVALID_STATUS',
              show.status === 'cancelled'
                ? 'The screening is already cancelled'
                : 'Only published screenings can be cancelled; delete a draft instead',
            ),
          );
        else if (now >= show.startAt) failures.add(index, started);
        else if (claim && (claim.activeHolds > 0 || claim.activeOrders > 0))
          failures.add(
            index,
            new ShowtimeException(
              'SHOWTIME.HAS_BOOKINGS',
              'Seats are held or sold for this screening',
            ),
          );
      });
      failures.check();
      const shows = orderedRows(
        ids,
        await this.repo.cancelMany(tx, ids, input.reason, input.note),
        failures,
        started,
      );
      await this.audit.recordMany(
        tx,
        shows.map((show) => ({
          ...actor,
          action: 'showtime.cancel',
          cinemaId: show.cinemaId,
          targetType: 'showtime',
          targetId: show.id,
          changes: diffChanges<Partial<Showtime>>(locked.get(show.id)!, show, AUDIT_FIELDS),
        })),
      );
      return shows;
    });
  }
}
