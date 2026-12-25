import { Body, Controller, Param, Patch, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, RequirePermission, type AuthContext } from '#/common/auth/index.js';
import { ApiSurface, Operation } from '#/common/openapi/index.js';
import { IdParamsDto } from '#/common/requests/index.js';
import { operator } from '#/modules/audit-logs/audit-context.js';
import { SeatDto, UpdateSeatStatusDto } from './dto/seats.dto.js';
import { SeatsService } from './seats.service.js';

@Controller('admin/seats')
@ApiTags('Seats')
@ApiSurface('admin')
export class AdminSeatsController {
  constructor(private readonly seats: SeatsService) {}

  @Patch(':id/status')
  @RequirePermission('seats:manage')
  @Operation({
    operationId: 'updateSeatStatus',
    summary: 'Activate or deactivate a seat (admin)',
    description:
      'Accepts only status (active or inactive); structural edits are rejected with 400. ' +
      'Returns 404 SEAT.NOT_FOUND when missing or outside caller cinema scope, ' +
      '409 SEAT.CLOSED when the cinema or room is closed, ' +
      '409 SEAT.IN_USE when deactivating a seat with active holds or sold tickets, or ' +
      '409 SEAT.MISSING_PRICE when activating a seat whose type lacks a base price on a published screening on sale.',
    response: SeatDto,
    errors: [404, 409],
  })
  async updateStatus(
    @Param() { id }: IdParamsDto,
    @Body() body: UpdateSeatStatusDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return SeatDto.from(
      await this.seats.updateStatus(id, { status: body.status }, operator(auth, req)),
    );
  }
}
