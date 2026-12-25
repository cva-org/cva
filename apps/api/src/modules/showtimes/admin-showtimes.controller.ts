import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, RequirePermission, type AuthContext } from '#/common/auth/index.js';
import { Operation, Paginated } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { LowercaseIdParamsDto } from '#/common/requests/index.js';
import { Paged } from '#/common/responses/index.js';
import { operator } from '#/modules/audit-logs/audit-context.js';
import { PreviewShowtimePricesDto } from './dto/showtime-prices.dto.js';
import {
  assertUniqueIds,
  BulkCancelShowtimesDto,
  BulkCreateShowtimesDto,
  BulkShowtimeIdsDto,
  BulkShowtimesResultDto,
  CancelShowtimeDto,
  CreateShowtimeDto,
  ListShowtimesQueryDto,
  MAX_BULK_SHOWTIMES,
  ShowtimeAdminDto,
  ShowtimeScheduleDto,
  UpdateSalesWindowDto,
  UpdateShowtimeDto,
} from './dto/showtimes.dto.js';
import { ShowtimeCancellationService } from './showtime-cancellation.service.js';
import { ShowtimePricingService } from './showtime-pricing.service.js';
import { ShowtimesService } from './showtimes.service.js';

const batchDescription = `Atomic batch of up to ${MAX_BULK_SHOWTIMES} screenings. IDs follow input order. Error fields use zero-based indices. Missing or inaccessible resources return 404 without resourceId. `;

@Controller('admin/showtimes')
@ApiTags('Showtimes')
@ApiSurface('admin')
export class AdminShowtimesController {
  constructor(
    private readonly showtimes: ShowtimesService,
    private readonly cancellation: ShowtimeCancellationService,
    private readonly pricing: ShowtimePricingService,
  ) {}

  @Post('bulk')
  @RequirePermission('showtimes:manage')
  @Operation({
    operationId: 'createShowtimes',
    summary: 'Create draft screenings',
    description:
      batchDescription +
      'Send one item per screening. Room overlaps and duplicate starts return 409. Preflight errors identify items.i.startAt. A database conflict during insertion targets items.0.startAt for one item or items for multiple items.',
    status: 201,
    response: BulkShowtimesResultDto,
    errors: [404, 409, 422],
  })
  async createMany(
    @Body() body: BulkCreateShowtimesDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    const shows = await this.showtimes.createMany(body.items.map(toDraft), operator(auth, req));
    return BulkShowtimesResultDto.from(shows);
  }

  @Post('bulk/publish')
  @RequirePermission('showtimes:manage')
  @Operation({
    operationId: 'publishShowtimes',
    summary: 'Publish drafts with complete pricing',
    description:
      batchDescription +
      'Only future drafts with prices for every active seat type can be published. Changes to the room, movie version, start time, preroll or sales opening between the initial read and the lock reject the batch with SHOWTIME.INVALID_STATUS at ids.i.',
    status: 200,
    response: BulkShowtimesResultDto,
    errors: [404, 409, 422],
  })
  async publishMany(
    @Body() body: BulkShowtimeIdsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    assertUniqueIds(body.ids);
    const shows = await this.showtimes.publishMany(body.ids, operator(auth, req));
    return BulkShowtimesResultDto.from(shows);
  }

  @Post('bulk/cancel')
  @RequirePermission('showtimes:manage')
  @Operation({
    operationId: 'cancelShowtimes',
    summary: 'Cancel future screenings without active bookings',
    description:
      batchDescription +
      'A single held or sold seat blocks the entire batch with 409 SHOWTIME.HAS_BOOKINGS.',
    status: 200,
    response: BulkShowtimesResultDto,
    errors: [404, 409],
  })
  async cancelMany(
    @Body() body: BulkCancelShowtimesDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    assertUniqueIds(body.ids);
    const shows = await this.cancellation.cancelMany(
      body.ids,
      toCancelInput(body),
      operator(auth, req),
    );
    return BulkShowtimesResultDto.from(shows);
  }

  @Post('bulk/delete')
  @RequirePermission('showtimes:manage')
  @Operation({
    operationId: 'deleteShowtimes',
    summary: 'Delete draft screenings',
    description: batchDescription + 'Only drafts can be deleted, including past drafts.',
    status: 200,
    response: BulkShowtimesResultDto,
    errors: [404, 409],
  })
  async deleteMany(
    @Body() body: BulkShowtimeIdsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    assertUniqueIds(body.ids);
    const shows = await this.showtimes.deleteDrafts(body.ids, operator(auth, req));
    return BulkShowtimesResultDto.from(shows);
  }

  @Get()
  @ApiSurface('admin', 'staff')
  @RequirePermission('showtimes:read')
  @Operation({
    operationId: 'listShowtimes',
    summary: 'List screenings of every status (staff)',
    description:
      'from and to are inclusive business dates at most 31 days apart. Filters by cinemaId, roomId, movieId and status; ordered by start time. ' +
      'Staff and managers only see their own cinema. Each item names its cinema, room, movie, version and layout version.',
    response: Paginated(ShowtimeScheduleDto),
  })
  async list(@Query() query: ListShowtimesQueryDto, @CurrentUser() auth: AuthContext) {
    const { page, now } = await this.showtimes.list(query, auth);
    return Paged.of(
      page.items.map((item) => ShowtimeScheduleDto.fromScheduled(item, now)),
      page.total,
      query,
    );
  }

  @Get(':id')
  @ApiSurface('admin', 'staff')
  @RequirePermission('showtimes:read')
  @Operation({
    operationId: 'getShowtime',
    summary: 'Read a screening of any status (staff)',
    description:
      'Returns 404 SHOWTIME.NOT_FOUND for a missing screening or one outside your cinema.',
    response: ShowtimeScheduleDto,
    errors: [404],
  })
  async get(@Param() { id }: LowercaseIdParamsDto, @CurrentUser() auth: AuthContext) {
    const { item, now } = await this.showtimes.get(id, auth);
    return ShowtimeScheduleDto.fromScheduled(item, now);
  }

  @Patch(':id')
  @RequirePermission('showtimes:manage')
  @Operation({
    operationId: 'updateShowtime',
    summary: 'Edit a draft screening',
    description:
      'Missing fields are kept; salesOpenAt null clears it. The room, version and times are checked again as when scheduling, and end, cleanup, sales close and business date are recalculated from the current movie duration. ' +
      'Returns 404 outside scope, 409 SHOWTIME.INVALID_STATUS for a published or cancelled screening (cancel it instead), 409 SHOWTIME.SCHEDULE_CONFLICT for room overlap or SHOWTIME.DUPLICATE_START for the same version starting at the same cinema and instant and 422 for invalid time, room, version or format.',
    response: ShowtimeAdminDto,
    errors: [404, 409, 422],
  })
  async update(
    @Param() { id }: LowercaseIdParamsDto,
    @Body() body: UpdateShowtimeDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    const { roomId, movieVersionId, prerollMinutes, startAt, salesOpenAt } = body;
    const changes = {
      roomId,
      movieVersionId,
      prerollMinutes,
      startAt: startAt === undefined ? undefined : new Date(startAt),
      salesOpenAt: typeof salesOpenAt === 'string' ? new Date(salesOpenAt) : salesOpenAt,
    };
    const { show, now } = await this.showtimes.updateDraft(id, changes, operator(auth, req));
    return ShowtimeAdminDto.from(show, now);
  }

  @Delete(':id')
  @RequirePermission('showtimes:manage')
  @Operation({
    operationId: 'deleteShowtime',
    summary: 'Delete a draft screening',
    description:
      'Returns 404 outside scope and 409 SHOWTIME.INVALID_STATUS for a published or cancelled screening; cancel a published one instead.',
    errors: [404, 409],
  })
  async delete(
    @Param() { id }: LowercaseIdParamsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    await this.showtimes.deleteDraft(id, operator(auth, req));
  }

  @Get(':id/prices')
  @RequirePermission('prices:read')
  @Operation({
    operationId: 'previewShowtimePrices',
    summary: 'Preview stored ticket prices and components',
    description:
      'Includes drafts. Format surcharges already include occupancy. Returns 404 outside cinema scope and 422 PRICING.NO_MATCH for a missing base price.',
    response: PreviewShowtimePricesDto,
    errors: [404, 422],
  })
  async previewPrices(@Param() { id }: LowercaseIdParamsDto, @CurrentUser() auth: AuthContext) {
    return PreviewShowtimePricesDto.from(id, await this.pricing.previewPrices(id, auth));
  }

  @Post()
  @RequirePermission('showtimes:manage')
  @Operation({
    operationId: 'createShowtime',
    summary: 'Schedule a draft screening',
    description:
      'Admin or manager of this cinema. Use a future five-minute mark with UTC offset. Preroll defaults to 10 minutes. The room stays reserved through cleanup. Returns 404 for missing or inaccessible resources, 409 SHOWTIME.SCHEDULE_CONFLICT for room overlap or SHOWTIME.DUPLICATE_START for the same version starting at the same cinema and instant and 422 for invalid time, format or catalog state.',
    status: 201,
    response: ShowtimeAdminDto,
    errors: [404, 409, 422],
  })
  async create(
    @Body() body: CreateShowtimeDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    const { show, now } = await this.showtimes.create(toDraft(body), operator(auth, req));
    return ShowtimeAdminDto.from(show, now);
  }

  @Post(':id/publish')
  @RequirePermission('showtimes:manage')
  @Operation({
    operationId: 'publishShowtime',
    summary: 'Publish a draft with the latest room layout',
    description:
      'Check all active seat prices. Default sales opening is 05:00 in Vietnam three days before the business date. Returns 404 outside scope, 409 SHOWTIME.INVALID_STATUS if the draft status or schedule changes while acquiring locks, or 422 for invalid resources, time or SHOWTIME.MISSING_PRICE.',
    response: ShowtimeAdminDto,
    errors: [404, 409, 422],
  })
  async publish(
    @Param() { id }: LowercaseIdParamsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    const { show, now } = await this.showtimes.publish(id, operator(auth, req));
    return ShowtimeAdminDto.from(show, now);
  }

  @Patch(':id/sales-window')
  @RequirePermission('showtimes:manage')
  @Operation({
    operationId: 'updateShowtimeSalesWindow',
    summary: 'Change the opening time before sales begin',
    description:
      'Send null to clear a draft or restore the published default. Returns 404 outside scope, 409 SHOWTIME.SALES_LOCKED or SHOWTIME.INVALID_STATUS, and 422 SHOWTIME.INVALID_TIME when opening at or after start.',
    response: ShowtimeAdminDto,
    errors: [404, 409, 422],
  })
  async changeSalesWindow(
    @Param() { id }: LowercaseIdParamsDto,
    @Body() body: UpdateSalesWindowDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    const open = body.salesOpenAt === null ? null : new Date(body.salesOpenAt);
    const { show, now } = await this.showtimes.changeSalesWindow(id, open, operator(auth, req));
    return ShowtimeAdminDto.from(show, now);
  }

  @Post(':id/cancel')
  @RequirePermission('showtimes:manage')
  @Operation({
    operationId: 'cancelShowtime',
    summary: 'Cancel a published screening before it starts',
    description:
      'Admin or manager of the screening cinema. Keeps the screening, its layout and history, records the reason, note and server time, and frees the room slot. ' +
      'Returns 404 SHOWTIME.NOT_FOUND outside scope, 409 SHOWTIME.INVALID_STATUS for a draft (delete it instead) or an already cancelled screening, ' +
      '409 SHOWTIME.ALREADY_STARTED once it has started and 409 SHOWTIME.HAS_BOOKINGS while seats are held or sold. Never refunds or deletes orders.',
    response: ShowtimeAdminDto,
    errors: [404, 409],
  })
  async cancel(
    @Param() { id }: LowercaseIdParamsDto,
    @Body() body: CancelShowtimeDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    const { show, now } = await this.cancellation.cancel(
      id,
      toCancelInput(body),
      operator(auth, req),
    );
    return ShowtimeAdminDto.from(show, now);
  }
}

function toDraft({ startAt, salesOpenAt, ...body }: CreateShowtimeDto) {
  return {
    ...body,
    startAt: new Date(startAt),
    salesOpenAt: salesOpenAt ? new Date(salesOpenAt) : null,
  };
}

function toCancelInput({ reason, note }: CancelShowtimeDto) {
  return { reason, note: note || null };
}
