import { Body, Controller, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiBody, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, RequirePermission, type AuthContext } from '#/common/auth/index.js';
import { Operation, Paginated } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { IdParamsDto } from '#/common/requests/index.js';
import { Paged } from '#/common/responses/index.js';
import { auditContext } from '../audit-logs/audit-context.js';
import {
  BanUserDto,
  ChangeUserCinemaDto,
  ChangeUserRoleDto,
  CreateUserDto,
  ListUsersQueryDto,
  ResetUserPasswordDto,
  UpdateUserDto,
  UserAdminDto,
} from './dto/users.dto.js';
import { UserAdminService } from './user-admin.service.js';
import { UsersService } from './users.service.js';

@Controller('admin/users')
@ApiTags('Users')
@ApiSurface('admin')
export class AdminUsersController {
  constructor(
    private readonly users: UsersService,
    private readonly admin: UserAdminService,
  ) {}

  @Get()
  @RequirePermission('users:read')
  @Operation({
    operationId: 'listUsers',
    summary: 'List users (admin)',
    description:
      'Customers and employees. `q` matches part of the email or full name, ignoring case.',
    response: Paginated(UserAdminDto),
  })
  async list(@Query() query: ListUsersQueryDto) {
    const { items, total } = await this.users.list(query);
    return Paged.of(
      items.map((user) => UserAdminDto.from(user)),
      total,
      query,
    );
  }

  @Post()
  @RequirePermission('users:create')
  @Operation({
    operationId: 'createUser',
    summary: 'Create an employee account (admin)',
    description:
      'For staff, managers and admins; customers register themselves. The email counts as ' +
      'verified and no mail is sent. Requires cinemaId for staff and managers only. Returns 404 USER.CINEMA_NOT_FOUND, 422 USER.INVALID_CINEMA or 409 USER.EMAIL_TAKEN.',
    status: 201,
    response: UserAdminDto,
    errors: [404, 409, 422],
  })
  async create(@Body() body: CreateUserDto, @CurrentUser() auth: AuthContext, @Req() req: Request) {
    return UserAdminDto.from(await this.admin.createEmployee(body, auditContext(auth, req)));
  }

  @Get(':id')
  @RequirePermission('users:read')
  @Operation({
    operationId: 'getUser',
    summary: 'Get a user (admin)',
    description: 'Returns USER.NOT_FOUND when the user does not exist.',
    response: UserAdminDto,
    errors: [404],
  })
  async get(@Param() { id }: IdParamsDto) {
    return UserAdminDto.from(await this.users.get(id));
  }

  @Patch(':id')
  @RequirePermission('users:update')
  @Operation({
    operationId: 'updateUser',
    summary: 'Update a user (admin)',
    description:
      'Only the fields sent are changed, and a new email counts as verified. Returns 404 ' +
      'USER.NOT_FOUND or 409 USER.EMAIL_TAKEN.',
    response: UserAdminDto,
    errors: [404, 409],
  })
  async update(
    @Param() { id }: IdParamsDto,
    @Body() body: UpdateUserDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return UserAdminDto.from(await this.admin.update(id, body, auditContext(auth, req)));
  }

  @Put(':id/cinema')
  @RequirePermission('users:update-cinema')
  @Operation({
    operationId: 'changeUserCinema',
    summary: 'Assign a staff member or manager to a cinema (admin)',
    description:
      'Reassigning revokes all sessions. Repeating the current assignment is safe. Returns 404 USER.NOT_FOUND or USER.CINEMA_NOT_FOUND, or 422 USER.INVALID_CINEMA.',
    response: UserAdminDto,
    errors: [404, 422],
  })
  async changeCinema(
    @Param() { id }: IdParamsDto,
    @Body() { cinemaId }: ChangeUserCinemaDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return UserAdminDto.from(await this.admin.changeCinema(id, cinemaId, auditContext(auth, req)));
  }

  @Patch(':id/role')
  @RequirePermission('users:update-role')
  @Operation({
    operationId: 'changeUserRole',
    summary: "Change a user's role (admin)",
    description:
      'Updates role and cinema together and revokes sessions. Returns 404 USER.NOT_FOUND or USER.CINEMA_NOT_FOUND, 422 USER.INVALID_CINEMA, USER.CANNOT_CHANGE_OWN_ROLE ' +
      'or USER.LAST_ADMIN.',
    response: UserAdminDto,
    errors: [404, 422],
  })
  async changeRole(
    @Param() { id }: IdParamsDto,
    @Body() { role, cinemaId }: ChangeUserRoleDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return UserAdminDto.from(
      await this.admin.changeRole(id, role, auditContext(auth, req), cinemaId),
    );
  }

  @Post(':id/ban')
  @ApiBody({ type: BanUserDto, required: false })
  @RequirePermission('users:ban')
  @Operation({
    operationId: 'banUser',
    summary: 'Ban a user (admin)',
    description:
      'Signs the user out of every device and blocks signing in. Permission routes reject revoked sessions. Returns 404 USER.NOT_FOUND, 409 USER.ALREADY_BANNED, ' +
      'or 422 USER.CANNOT_BAN_SELF or USER.LAST_ADMIN.',
    response: UserAdminDto,
    errors: [404, 409, 422],
  })
  async ban(
    @Param() { id }: IdParamsDto,
    @Body() body: BanUserDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ) {
    return UserAdminDto.from(await this.admin.ban(id, body.reason, auditContext(auth, req)));
  }

  @Post(':id/unban')
  @RequirePermission('users:ban')
  @Operation({
    operationId: 'unbanUser',
    summary: 'Unban a user (admin)',
    description: 'Returns 404 USER.NOT_FOUND or 409 USER.ALREADY_ACTIVE.',
    response: UserAdminDto,
    errors: [404, 409],
  })
  async unban(@Param() { id }: IdParamsDto, @CurrentUser() auth: AuthContext, @Req() req: Request) {
    return UserAdminDto.from(await this.admin.unban(id, auditContext(auth, req)));
  }

  @Post(':id/password')
  @RequirePermission('users:update')
  @Operation({
    operationId: 'resetUserPassword',
    summary: 'Reset an employee password (admin)',
    description:
      'Resets the password and revokes all sessions for staff, managers or admins. ' +
      'Returns 403 FORBIDDEN for a customer or 404 USER.NOT_FOUND.',
    status: 204,
    errors: [404],
  })
  async resetPassword(
    @Param() { id }: IdParamsDto,
    @Body() { newPassword }: ResetUserPasswordDto,
    @CurrentUser() auth: AuthContext,
    @Req() req: Request,
  ): Promise<void> {
    await this.admin.resetPassword(id, newPassword, auditContext(auth, req));
  }
}
