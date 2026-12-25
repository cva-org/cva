import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, RequirePermission, type AuthContext } from '#/common/auth/index.js';
import { ApiSurface, Operation, Paginated } from '#/common/openapi/index.js';
import { IdParamsDto, PageQueryDto } from '#/common/requests/index.js';
import { Paged } from '#/common/responses/index.js';
import { auditContext, operator } from '#/modules/audit-logs/audit-context.js';
import {
  CopyLayoutDraftDto,
  DeleteLayoutDraftQueryDto,
  LayoutDraftDto,
  LayoutDto,
  LayoutSummaryDto,
  PublishLayoutDraftDto,
  SaveLayoutDraftDto,
} from '../layouts/dto/layouts.dto.js';
import { LayoutsService } from '../layouts/layouts.service.js';
import { RoomDto, UpdateRoomDto } from './dto/rooms.dto.js';
import { RoomsService } from './rooms.service.js';

@Controller('admin/rooms')
@ApiSurface('admin')
export class AdminRoomsController {
  constructor(
    private readonly rooms: RoomsService,
    private readonly layouts: LayoutsService,
  ) {}

  @ApiTags('Rooms')
  @Get(':id')
  @RequirePermission('rooms:read')
  @Operation({
    operationId: 'getRoom',
    summary: 'Read a room within caller scope (staff)',
    description:
      'Returns 404 ROOM.NOT_FOUND when missing or outside the caller cinema scope. ' +
      'Includes the published layout summary and sellable flag.',
    response: RoomDto,
    errors: [404],
  })
  async get(@Param() { id }: IdParamsDto, @CurrentUser() auth: AuthContext) {
    return RoomDto.from(await this.rooms.get(id, auth));
  }

  @ApiTags('Rooms')
  @Patch(':id')
  @RequirePermission('rooms:manage')
  @Operation({
    operationId: 'updateRoom',
    summary: 'Update room details, capabilities or status (admin)',
    description:
      'Status transitions follow draft → active ↔ inactive → closed; closed is terminal. ' +
      'Activating requires a published layout with at least one active seat. ' +
      'Returns 404 ROOM.NOT_FOUND, 409 ROOM.CODE_TAKEN or ROOM.SCHEDULED when deactivating, closing or removing a format required by running/upcoming screenings, ' +
      'and 422 ROOM.CLOSED, ROOM.INVALID_STATUS_TRANSITION, ROOM.NO_PUBLISHED_LAYOUT or ROOM.EMPTY_LAYOUT.',
    response: RoomDto,
    errors: [404, 409, 422],
  })
  async update(
    @Param() { id }: IdParamsDto,
    @Body() body: UpdateRoomDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return RoomDto.from(await this.rooms.update(id, body, operator(auth, req)));
  }

  @ApiTags('Rooms')
  @Delete(':id')
  @RequirePermission('rooms:manage')
  @Operation({
    operationId: 'deleteRoom',
    summary: 'Delete a draft room (admin)',
    description:
      'Returns 404 ROOM.NOT_FOUND, 409 ROOM.IN_USE when referenced by layouts or screenings, ' +
      'and 422 ROOM.CLOSED or ROOM.NOT_DRAFT when not in draft status.',
    status: 204,
    errors: [404, 409, 422],
  })
  async delete(
    @Param() { id }: IdParamsDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ): Promise<void> {
    await this.rooms.delete(id, operator(auth, req));
  }

  @ApiTags('Room layouts')
  @Get(':id/layouts')
  @RequirePermission('layouts:read')
  @Operation({
    operationId: 'listRoomLayouts',
    summary: 'List layout versions of a room within caller scope (staff)',
    description:
      'Returns layout versions ordered from newest version to oldest, including status, publishedAt, grid dimensions, active seatCount and capacity. ' +
      'Returns 404 LAYOUT.ROOM_NOT_FOUND when the room does not exist or is outside the caller cinema scope.',
    response: Paginated(LayoutSummaryDto),
    errors: [404],
  })
  async listLayouts(
    @Param() { id }: IdParamsDto,
    @Query() query: PageQueryDto,
    @CurrentUser() auth: AuthContext,
  ) {
    const page = await this.layouts.listVersions(id, query, auth);
    return Paged.of(
      page.items.map((item) => LayoutSummaryDto.from(item)),
      page.total,
      query,
    );
  }

  @ApiTags('Room layouts')
  @Get(':id/layout-draft')
  @RequirePermission('layouts:manage')
  @Operation({
    operationId: 'getLayoutDraft',
    summary: 'Read the current draft or null (admin)',
    response: LayoutDraftDto,
    errors: [404],
  })
  async getDraft(@Param() { id }: IdParamsDto) {
    return LayoutDraftDto.from(await this.layouts.readDraft(id));
  }

  @ApiTags('Room layouts')
  @Put(':id/layout-draft')
  @RequirePermission('layouts:manage')
  @Operation({
    operationId: 'saveLayoutDraft',
    summary: 'Replace all seats in a room draft (admin)',
    description:
      'Send both expected fields as null for creation, otherwise echo the draft id and updatedAt. Stale edits return 409 LAYOUT.CHANGED. Use zero-based left anchors. Omit aisles. Empty drafts are allowed. Returns 404 LAYOUT.ROOM_NOT_FOUND, 409 LAYOUT.CLOSED or 422 LAYOUT.INVALID_SEAT at seats.i for placement errors or seats.i.seatTypeCode for unknown types.',
    response: LayoutDto,
    errors: [404, 409, 422],
  })
  async saveDraft(
    @Param() { id }: IdParamsDto,
    @Body() body: SaveLayoutDraftDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return LayoutDto.from(await this.layouts.save(id, body, auditContext(auth, req)));
  }

  @ApiTags('Room layouts')
  @Delete(':id/layout-draft')
  @RequirePermission('layouts:manage')
  @Operation({
    operationId: 'deleteLayoutDraft',
    summary: 'Delete the current layout draft of a room (admin)',
    description:
      'Returns 409 LAYOUT.CHANGED if the draft ID or timestamp has changed. Deletes only the draft layout and its seats; published and retired layouts remain intact. ' +
      'Returns 404 LAYOUT.ROOM_NOT_FOUND or LAYOUT.DRAFT_NOT_FOUND, or 409 LAYOUT.CLOSED when the cinema or room is closed.',
    status: 204,
    errors: [404, 409],
  })
  async deleteDraft(
    @Param() { id }: IdParamsDto,
    @Query() query: DeleteLayoutDraftQueryDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ): Promise<void> {
    await this.layouts.deleteDraft(id, query, auditContext(auth, req));
  }

  @ApiTags('Room layouts')
  @Post(':id/layout-draft/copy')
  @RequirePermission('layouts:manage')
  @Operation({
    operationId: 'copyLayoutDraft',
    summary: 'Copy an existing room layout version into a new draft (admin)',
    description:
      'Copies grid dimensions and seats from a previous version of the same room into a new draft version, leaving the source layout unchanged. ' +
      'Returns 404 LAYOUT.ROOM_NOT_FOUND or LAYOUT.NOT_FOUND (including when sourceLayoutId belongs to another room), ' +
      '409 LAYOUT.DRAFT_EXISTS when a draft already exists or LAYOUT.CLOSED when the cinema or room is closed, ' +
      'or 422 LAYOUT.INVALID_GRID or LAYOUT.INVALID_SEAT.',
    status: 201,
    response: LayoutDto,
    errors: [404, 409, 422],
  })
  async copyDraft(
    @Param() { id }: IdParamsDto,
    @Body() body: CopyLayoutDraftDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return LayoutDto.from(
      await this.layouts.copyDraft(id, body.sourceLayoutId, auditContext(auth, req)),
    );
  }

  @ApiTags('Room layouts')
  @Post(':id/layout-draft/publish')
  @RequirePermission('layouts:manage')
  @Operation({
    operationId: 'publishLayoutDraft',
    summary: 'Publish the room draft and retire the previous layout (admin)',
    description:
      'Echo the saved draft id and updatedAt. Stale edits return 409 LAYOUT.CHANGED. Returns 404 LAYOUT.ROOM_NOT_FOUND or LAYOUT.DRAFT_NOT_FOUND, 409 LAYOUT.CLOSED, 422 LAYOUT.EMPTY or LAYOUT.INVALID_SEAT.',
    response: LayoutDto,
    errors: [404, 409, 422],
  })
  async publishDraft(
    @Param() { id }: IdParamsDto,
    @Body() body: PublishLayoutDraftDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return LayoutDto.from(await this.layouts.publish(id, body, auditContext(auth, req)));
  }
}
