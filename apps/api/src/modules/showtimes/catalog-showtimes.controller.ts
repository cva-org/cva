import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '#/common/auth/index.js';
import { Operation, Paginated } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { LowercaseIdParamsDto } from '#/common/requests/index.js';
import { Paged, Snapshot } from '#/common/responses/index.js';
import { CatalogShowtimesService } from './catalog-showtimes.service.js';
import { ScreeningSeatInventoryDto } from './dto/catalog-seats.dto.js';
import { ListCatalogShowtimesQueryDto, ShowtimePublicDto } from './dto/catalog-showtimes.dto.js';
import { PublicShowtimePricesDto } from './dto/showtime-prices.dto.js';
import { CatalogSeatInventory } from './ports/catalog-seat-inventory.js';
import { businessMinute } from './schedule.policy.js';
import { ShowtimePricingService } from './showtime-pricing.service.js';

const VISIBILITY =
  'Lists published screenings until sales close, also before sales open, when the cinema and room are active with an active seat, the movie is published and its version active. ';

@Controller('catalog/showtimes')
@ApiTags('Showtimes')
@ApiSurface('user')
@Public()
export class CatalogShowtimesController {
  constructor(
    private readonly showtimes: CatalogShowtimesService,
    private readonly pricing: ShowtimePricingService,
    private readonly seats: CatalogSeatInventory,
  ) {}

  @Get(':id/seats')
  @Operation({
    operationId: 'getCatalogShowtimeSeats',
    summary: 'Get seat inventory and availability for a public screening',
    description:
      'Reads the layout version locked on the screening, including inactive seats as unavailable, ' +
      'paid unreleased seats as sold, and unexpired pending/pending_payment holds as held. ' +
      'Returns 404 SEAT.SHOWTIME_NOT_FOUND for hidden or unknown screenings.',
    response: ScreeningSeatInventoryDto,
    errors: [404],
  })
  async getScreeningInventory(@Param() { id }: LowercaseIdParamsDto) {
    return ScreeningSeatInventoryDto.from(await this.seats.getScreeningInventory(id));
  }

  @Get(':id/prices')
  @Operation({
    operationId: 'getPublicShowtimePrices',
    summary: 'Get ticket prices by seat type',
    description:
      'Published screenings are visible before sales open and until sales close. Amounts are per whole seat in VND. Returns 404 for hidden screenings and 422 PRICING.NO_MATCH for a missing base price.',
    response: PublicShowtimePricesDto,
    errors: [404, 422],
  })
  async publicPrices(@Param() { id }: LowercaseIdParamsDto) {
    return PublicShowtimePricesDto.from(id, await this.pricing.getPublicPrices(id));
  }

  @Get()
  @Operation({
    operationId: 'listCatalogShowtimes',
    summary: 'List public screenings',
    description:
      VISIBILITY +
      'Ordered by start time. Hidden screenings are left out before counting. isOnSale tells whether seats can be held now.',
    response: Paginated(ShowtimePublicDto),
  })
  async list(@Query() { timeFrom, timeTo, ...query }: ListCatalogShowtimesQueryDto) {
    const { now, items, total } = await this.showtimes.list({
      ...query,
      fromMinute: timeFrom === undefined ? undefined : businessMinute(timeFrom),
      toMinute: timeTo === undefined ? undefined : businessMinute(timeTo, true),
    });
    const page = Paged.of(
      items.map((show) => ShowtimePublicDto.from(show, now)),
      total,
      query,
    );
    return Snapshot.of(page, now);
  }

  @Get(':id')
  @Operation({
    operationId: 'getCatalogShowtime',
    summary: 'Get a public screening',
    description: VISIBILITY + 'Returns 404 SHOWTIME.NOT_FOUND for a hidden screening.',
    response: ShowtimePublicDto,
    errors: [404],
  })
  async get(@Param() { id }: LowercaseIdParamsDto) {
    const { item, now } = await this.showtimes.get(id);
    return Snapshot.of(ShowtimePublicDto.from(item, now), now);
  }
}
