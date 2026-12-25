import { Injectable } from '@nestjs/common';
import type { Tx } from '#/database/database.service.js';
import type {
  OnSaleScreenings,
  PriceListCoverage,
} from '#/modules/pricing/ports/on-sale-screenings.js';
import { ScheduleRooms } from './ports/schedule-rooms.js';
import { ScheduleVersions } from './ports/schedule-versions.js';
import { requiredLabel } from './showtime-labels.js';
import { ShowtimeUsageReader } from './showtime-usage.reader.js';

/** Screenings a price change could leave without a price: published and still selling. */
@Injectable()
export class OnSaleScreeningsReader implements OnSaleScreenings {
  constructor(
    private readonly usage: ShowtimeUsageReader,
    private readonly rooms: ScheduleRooms,
    private readonly versions: ScheduleVersions,
  ) {}

  async within(tx: Tx, coverages: readonly PriceListCoverage[]) {
    if (!coverages.length) return [];
    const rows = await this.usage.onSaleWithin(tx, coverages);
    if (!rows.length) return [];

    const layoutIds = [...new Set(rows.map((r) => r.layoutId))];
    const seatTypes = await this.rooms.seatTypesByLayout(tx, layoutIds, false);
    const versionIds = [...new Set(rows.map((r) => r.versionId))];
    const versions = await this.versions.findVersions(tx, versionIds);
    return rows.map(({ layoutId, versionId, ...row }) => {
      const version = requiredLabel(versions, versionId, 'version', row.id);
      return {
        ...row,
        dimension: version.dimension,
        experience: version.experience,
        seatTypes: seatTypes.get(layoutId) ?? [],
      };
    });
  }
}
