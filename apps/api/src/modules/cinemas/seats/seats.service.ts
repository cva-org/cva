import { Injectable } from '@nestjs/common';
import { inCinemaScope } from '#/common/auth/cinema-scope.js';
import { databaseNow, type DatabaseClock } from '#/database/clock.js';
import { Database } from '#/database/database.service.js';
import type { Operator } from '#/modules/audit-logs/audit-logs.model.js';
import { diffChanges } from '#/modules/audit-logs/diff-changes.js';
import { AuditWriter } from '#/modules/audit-logs/ports/audit-writer.js';
import { SeatException } from '../cinemas.errors.js';
import type {
  ScreeningSeatInventory,
  SeatStatusChanges,
  SeatWithDetails,
} from '../layouts/layouts.model.js';
import { LayoutsRepository } from '../layouts/layouts.repository.js';
import { OrderSeatClaims } from '../ports/order-seat-claims.js';
import { PublicScreeningReader } from '../ports/public-screening-reader.js';
import { SeatPricingCoverage } from '../ports/seat-pricing-coverage.js';
import { SeatShowtimeUsage } from '../ports/seat-showtime-usage.js';
import { resolveSeatAvailability } from './seats.policy.js';
import { SeatsRepository } from './seats.repository.js';

@Injectable()
export class SeatsService {
  /** Replaced in tests. */
  clock: DatabaseClock = databaseNow;

  constructor(
    private readonly db: Database,
    private readonly seats: SeatsRepository,
    private readonly layouts: LayoutsRepository,
    private readonly screenings: PublicScreeningReader,
    private readonly showtimes: SeatShowtimeUsage,
    private readonly claims: OrderSeatClaims,
    private readonly pricing: SeatPricingCoverage,
    private readonly audit: AuditWriter,
  ) {}

  getScreeningInventory(showtimeId: string): Promise<ScreeningSeatInventory> {
    return this.db.readSnapshot(async (tx) => {
      const now = await this.clock(tx);
      const screening = await this.screenings.findPublicById(tx, showtimeId, now);
      if (!screening) {
        throw new SeatException('SEAT.SHOWTIME_NOT_FOUND', 'Screening not found');
      }
      const layout = await this.layouts.with(tx).findLayoutById(screening.layoutId);
      if (!layout) {
        throw new SeatException('SEAT.SHOWTIME_NOT_FOUND', 'Screening not found');
      }

      const seatIds = layout.seats.map((seat) => seat.id);
      const claimMap = await this.claims.byShowtimeSeats(tx, showtimeId, seatIds, now);

      return {
        showtimeId: screening.id,
        layoutId: layout.id,
        version: layout.version,
        gridRows: layout.gridRows,
        gridCols: layout.gridCols,
        // Physical screening capacity includes inactive seats, unlike layout summaries.
        capacity: layout.seats.reduce((total, seat) => total + seat.maxOccupancy, 0),
        seats: layout.seats.map((seat) => ({
          ...seat,
          availability: resolveSeatAvailability(seat.status, claimMap.get(seat.id)),
        })),
      };
    });
  }

  async updateStatus(
    id: string,
    input: SeatStatusChanges,
    { auth, actor }: Operator,
  ): Promise<SeatWithDetails> {
    const scoped = await this.seats.findWithScope(id);
    if (!scoped || !inCinemaScope(auth, scoped.cinemaId)) {
      throw new SeatException('SEAT.NOT_FOUND', 'Seat not found');
    }

    return this.db.transaction(async (tx) => {
      const seats = this.seats.with(tx);
      const parents = await seats.lockParents({
        cinemaId: scoped.cinemaId,
        roomId: scoped.roomId,
        layoutId: scoped.layoutId,
      });
      if (!parents) {
        throw new SeatException('SEAT.NOT_FOUND', 'Seat not found');
      }
      if (parents.cinemaStatus === 'closed' || parents.roomStatus === 'closed') {
        throw new SeatException('SEAT.CLOSED', 'Closed cinemas or rooms cannot be modified');
      }

      // Lock active screenings before the seat row to keep the showtime -> seat lock order.
      const showtimeIds =
        input.status === 'inactive'
          ? await this.showtimes.lockActiveShowtimeIdsByLayout(
              tx,
              scoped.layoutId,
              await this.clock(tx),
            )
          : [];

      const before = await seats.lockById(id);
      if (!before) {
        throw new SeatException('SEAT.NOT_FOUND', 'Seat not found');
      }

      if (before.status === input.status) {
        return { ...before, width: scoped.width, maxOccupancy: scoped.maxOccupancy };
      }

      if (input.status === 'inactive' && showtimeIds.length > 0) {
        // Re-read clock after acquiring locks so holds that expired while waiting do not block.
        const claimed = await this.claims.claimedSeatIdsInShowtimes(
          tx,
          showtimeIds,
          [id],
          await this.clock(tx),
        );
        if (claimed.has(id)) {
          throw new SeatException(
            'SEAT.IN_USE',
            'Seat has active holds or sold tickets on scheduled screenings',
            'status',
          );
        }
      }

      if (input.status === 'active') {
        const priced = await this.pricing.ensureSeatTypePriced(tx, before.seatTypeCode, async () =>
          this.showtimes.onSaleScreeningDatesByLayout(tx, scoped.layoutId, await this.clock(tx)),
        );
        if (!priced) {
          throw new SeatException(
            'SEAT.MISSING_PRICE',
            `Seat type ${before.seatTypeCode} has no base price for published screenings on sale`,
            'status',
          );
        }
      }

      const after = await seats.updateStatus(id, input.status);
      await this.audit.record(tx, {
        ...actor,
        cinemaId: scoped.cinemaId,
        action: 'seat.status_change',
        targetType: 'seat',
        targetId: id,
        changes: diffChanges(before, after, ['status']),
      });

      return { ...after, width: scoped.width, maxOccupancy: scoped.maxOccupancy };
    });
  }
}
