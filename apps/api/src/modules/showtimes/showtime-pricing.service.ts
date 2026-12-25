import { Injectable } from '@nestjs/common';
import type { AuthContext } from '#/common/auth/auth-context.js';
import { inCinemaScope } from '#/common/auth/cinema-scope.js';
import { databaseNow, type DatabaseClock } from '#/database/clock.js';
import { Database } from '#/database/database.service.js';
import { SchedulePricing } from './ports/schedule-pricing.js';
import { ScheduleRooms } from './ports/schedule-rooms.js';
import { ScheduleVersions } from './ports/schedule-versions.js';
import { isPublicShowtime } from './schedule.policy.js';
import { ShowtimeException } from './showtimes.errors.js';
import { ShowtimesRepository } from './showtimes.repository.js';

const PRICE_ACCESS = { PUBLIC: 'public', PREVIEW: 'preview' } as const;
type PriceAccess =
  { kind: typeof PRICE_ACCESS.PUBLIC } | { kind: typeof PRICE_ACCESS.PREVIEW; auth: AuthContext };

@Injectable()
export class ShowtimePricingService {
  /** Tests replace it to stand on a time boundary. */
  clock: DatabaseClock = databaseNow;

  constructor(
    private readonly db: Database,
    private readonly repo: ShowtimesRepository,
    private readonly rooms: ScheduleRooms,
    private readonly versions: ScheduleVersions,
    private readonly pricing: SchedulePricing,
  ) {}

  getPublicPrices(id: string) {
    return this.quote(id, { kind: PRICE_ACCESS.PUBLIC });
  }

  previewPrices(id: string, auth: AuthContext) {
    return this.quote(id, { kind: PRICE_ACCESS.PREVIEW, auth });
  }

  private quote(id: string, access: PriceAccess) {
    return this.db.readSnapshot(async (tx) => {
      const show = await this.repo.findById(tx, id);
      const hidden = () => new ShowtimeException('SHOWTIME.NOT_FOUND', 'Screening not found');
      if (!show) throw hidden();
      const isPublic = access.kind === PRICE_ACCESS.PUBLIC;
      const visible = isPublic
        ? isPublicShowtime(show, await this.clock(tx))
        : inCinemaScope(access.auth, show.cinemaId);
      if (!visible) throw hidden();
      const versions = await this.versions.findVersions(tx, [show.movieVersionId]);
      const version = versions.get(show.movieVersionId);
      if (!version || (isPublic && (!version.published || !version.active))) throw hidden();
      const layouts = await this.rooms.seatTypesByLayout(tx, [show.layoutId], isPublic);
      const seats = layouts.get(show.layoutId);
      if (!seats?.length) throw hidden();
      const { cinemaId, showDate } = show;
      const { dimension, experience } = version;
      return this.pricing.quote(tx, { cinemaId, showDate, dimension, experience }, seats);
    });
  }
}
