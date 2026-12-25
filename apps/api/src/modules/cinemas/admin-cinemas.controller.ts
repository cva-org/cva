import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, RequirePermission, type AuthContext } from '#/common/auth/index.js';
import { ApiSurface, Operation, Paginated } from '#/common/openapi/index.js';
import { IdParamsDto } from '#/common/requests/index.js';
import { Paged } from '#/common/responses/index.js';
import { auditContext, operator } from '#/modules/audit-logs/audit-context.js';
import { CinemasService } from './cinemas.service.js';
import {
  CinemaAdminDto,
  CreateCinemaDto,
  ListCinemasQueryDto,
  UpdateCinemaDto,
} from './dto/cinemas.dto.js';
import { CreateRoomDto, ListRoomsQueryDto, RoomDto } from './rooms/dto/rooms.dto.js';
import { RoomsService } from './rooms/rooms.service.js';

@Controller('admin/cinemas')
@ApiSurface('admin')
export class AdminCinemasController {
  constructor(
    private readonly cinemas: CinemasService,
    private readonly rooms: RoomsService,
  ) {}

  @ApiTags('Cinemas')
  @Get()
  @ApiSurface('admin', 'staff')
  @RequirePermission('cinemas:read')
  @Operation({
    operationId: 'listCinemas',
    summary: 'List cinemas within caller scope (staff)',
    description:
      'Admins list every cinema; managers and staff only see their assigned cinema. ' +
      'Filters by q (name, slug, street address, ward or province), status and province. ' +
      'Sort by createdAt, name or province.',
    response: Paginated(CinemaAdminDto),
  })
  async list(@Query() query: ListCinemasQueryDto, @CurrentUser() auth: AuthContext) {
    const page = await this.cinemas.list(query, auth);
    return Paged.of(
      page.items.map((item) => CinemaAdminDto.from(item)),
      page.total,
      query,
    );
  }

  @ApiTags('Cinemas')
  @Post()
  @RequirePermission('cinemas:manage')
  @Operation({
    operationId: 'createCinema',
    summary: 'Create a draft cinema (admin)',
    description:
      'Creates a cinema in draft status. Returns 409 CINEMA.SLUG_TAKEN on duplicate slug.',
    status: 201,
    response: CinemaAdminDto,
    errors: [409],
  })
  async create(
    @Body() body: CreateCinemaDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return CinemaAdminDto.from(await this.cinemas.create(body, auditContext(auth, req)));
  }

  @ApiTags('Cinemas')
  @Get(':id')
  @ApiSurface('admin', 'staff')
  @RequirePermission('cinemas:read')
  @Operation({
    operationId: 'getCinema',
    summary: 'Read a cinema within caller scope (staff)',
    description: 'Returns 404 CINEMA.NOT_FOUND when missing or outside the caller cinema scope.',
    response: CinemaAdminDto,
    errors: [404],
  })
  async get(@Param() { id }: IdParamsDto, @CurrentUser() auth: AuthContext) {
    return CinemaAdminDto.from(await this.cinemas.get(id, auth));
  }

  @ApiTags('Cinemas')
  @Patch(':id')
  @RequirePermission('cinemas:manage')
  @Operation({
    operationId: 'updateCinema',
    summary: 'Update cinema details or status (admin)',
    description:
      'Missing fields are kept and null clears phone. Status transitions follow draft → active ↔ inactive → closed; ' +
      'closed is terminal. Returns 404 CINEMA.NOT_FOUND, 409 CINEMA.SLUG_TAKEN, CINEMA.SCHEDULED when deactivating/closing ' +
      'a cinema with running or upcoming screenings, or CINEMA.IN_USE when closing a cinema with assigned employees, ' +
      'and 422 CINEMA.CLOSED or CINEMA.INVALID_STATUS_TRANSITION.',
    response: CinemaAdminDto,
    errors: [404, 409, 422],
  })
  async update(
    @Param() { id }: IdParamsDto,
    @Body() body: UpdateCinemaDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return CinemaAdminDto.from(await this.cinemas.update(id, body, auditContext(auth, req)));
  }

  @ApiTags('Cinemas')
  @Delete(':id')
  @RequirePermission('cinemas:manage')
  @Operation({
    operationId: 'deleteCinema',
    summary: 'Delete a draft cinema (admin)',
    description:
      'Returns 404 CINEMA.NOT_FOUND, 409 CINEMA.IN_USE when referenced by rooms, assigned employees, screenings or other records, ' +
      'and 422 CINEMA.NOT_DRAFT when not in draft status.',
    status: 204,
    errors: [404, 409, 422],
  })
  async delete(
    @Param() { id }: IdParamsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ): Promise<void> {
    await this.cinemas.delete(id, auditContext(auth, req));
  }

  @ApiTags('Rooms')
  @Get(':id/rooms')
  @RequirePermission('rooms:read')
  @Operation({
    operationId: 'listRooms',
    summary: 'List rooms of a cinema within caller scope (staff)',
    description:
      'Returns 404 ROOM.NOT_FOUND when the cinema does not exist or is outside the caller cinema scope. ' +
      'Includes the published layout summary if available and whether the room is sellable.',
    response: Paginated(RoomDto),
    errors: [404],
  })
  async listRooms(
    @Param() { id }: IdParamsDto,
    @Query() query: ListRoomsQueryDto,
    @CurrentUser() auth: AuthContext,
  ) {
    const page = await this.rooms.list(id, query, auth);
    return Paged.of(
      page.items.map((item) => RoomDto.from(item)),
      page.total,
      query,
    );
  }

  @ApiTags('Rooms')
  @Post(':id/rooms')
  @RequirePermission('rooms:manage')
  @Operation({
    operationId: 'createRoom',
    summary: 'Create a draft room in a cinema (admin)',
    description:
      'Creates a room in draft status with an uppercased code unique among non-closed rooms in the cinema. ' +
      'Returns 404 ROOM.NOT_FOUND, 409 ROOM.CODE_TAKEN, or 422 ROOM.CLOSED when the cinema is closed.',
    status: 201,
    response: RoomDto,
    errors: [404, 409, 422],
  })
  async createRoom(
    @Param() { id }: IdParamsDto,
    @Body() body: CreateRoomDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return RoomDto.from(await this.rooms.create(id, body, operator(auth, req)));
  }
}
