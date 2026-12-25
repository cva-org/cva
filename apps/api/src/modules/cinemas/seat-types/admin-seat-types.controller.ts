import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, RequirePermission, type AuthContext } from '#/common/auth/index.js';
import { ApiSurface, Operation, Paginated } from '#/common/openapi/index.js';
import { Paged } from '#/common/responses/index.js';
import { auditContext } from '#/modules/audit-logs/audit-context.js';
import {
  CreateSeatTypeDto,
  ListSeatTypesQueryDto,
  SeatTypeDto,
  SeatTypeParamsDto,
  UpdateSeatTypeDto,
} from './dto/seat-types.dto.js';
import { SeatTypesService } from './seat-types.service.js';

@Controller('admin/seat-types')
@ApiTags('Seat types')
@ApiSurface('admin')
export class AdminSeatTypesController {
  constructor(private readonly seatTypes: SeatTypesService) {}

  @Get()
  @RequirePermission('seat-types:read')
  @Operation({
    operationId: 'listSeatTypes',
    summary: 'List seat types (staff)',
    description:
      'Filters by q (code or name), width and maxOccupancy. Sort by code, name, width, maxOccupancy or createdAt.',
    response: Paginated(SeatTypeDto),
  })
  async list(@Query() query: ListSeatTypesQueryDto) {
    const page = await this.seatTypes.list(query);
    return Paged.of(
      page.items.map((item) => SeatTypeDto.from(item)),
      page.total,
      query,
    );
  }

  @Post()
  @RequirePermission('seat-types:manage')
  @Operation({
    operationId: 'createSeatType',
    summary: 'Create a seat type (admin)',
    description:
      'Normalizes `code` to upper case. `width` (grid cells) and `maxOccupancy` (guests) are independent integers from 1 to 4. ' +
      'Returns 409 SEAT_TYPE.CODE_TAKEN when the code already exists.',
    status: 201,
    response: SeatTypeDto,
    errors: [409],
  })
  async create(
    @Body() body: CreateSeatTypeDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return SeatTypeDto.from(await this.seatTypes.create(body, auditContext(auth, req)));
  }

  @Patch(':code')
  @RequirePermission('seat-types:manage')
  @Operation({
    operationId: 'updateSeatType',
    summary: 'Update seat type name or dimensions (admin)',
    description:
      '`code` is immutable. `name` can always be updated; changing `width` or `maxOccupancy` when seats already use this type ' +
      'returns 409 SEAT_TYPE.IN_USE. Unknown codes return 404 SEAT_TYPE.NOT_FOUND.',
    response: SeatTypeDto,
    errors: [404, 409],
  })
  async update(
    @Param() { code }: SeatTypeParamsDto,
    @Body() body: UpdateSeatTypeDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return SeatTypeDto.from(await this.seatTypes.update(code, body, auditContext(auth, req)));
  }

  @Delete(':code')
  @RequirePermission('seat-types:manage')
  @Operation({
    operationId: 'deleteSeatType',
    summary: 'Delete an unused seat type (admin)',
    description:
      'Returns 404 SEAT_TYPE.NOT_FOUND when missing, or 409 SEAT_TYPE.IN_USE when referenced by room layout seats or price lists.',
    status: 204,
    errors: [404, 409],
  })
  async delete(
    @Param() { code }: SeatTypeParamsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ): Promise<void> {
    await this.seatTypes.delete(code, auditContext(auth, req));
  }
}
