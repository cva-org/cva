import { Body, Controller, Get, Patch, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Authenticated, CurrentUser, type AuthContext } from '#/common/auth/index.js';
import { Operation } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { ConfirmEmailChangeDto, MeDto, RequestEmailChangeDto, UpdateMeDto } from './dto/me.dto.js';
import { EmailChangeService } from './email-change.service.js';
import { ProfileService } from './profile.service.js';

/** Every web app reads the profile; only customers can change their email. */
@Controller('me')
@ApiTags('Me')
@ApiSurface('user', 'admin', 'staff')
export class MeController {
  constructor(
    private readonly profiles: ProfileService,
    private readonly emailChanges: EmailChangeService,
  ) {}

  @Get()
  @Authenticated()
  @Operation({
    operationId: 'getMe',
    summary: 'Get my profile',
    description: 'The web calls this after a refresh to learn who is signed in.',
    response: MeDto,
  })
  async get(@CurrentUser() { userId }: AuthContext) {
    return MeDto.from(await this.profiles.get(userId));
  }

  @Patch()
  @Authenticated()
  @Operation({
    operationId: 'updateMe',
    summary: 'Update my profile',
    description:
      'Updates only the fields sent. Email and role cannot be changed here; unknown fields are ignored.',
    response: MeDto,
  })
  async update(@CurrentUser() { userId }: AuthContext, @Body() body: UpdateMeDto) {
    return MeDto.from(await this.profiles.update(userId, body));
  }

  @Post('email')
  @ApiSurface('user')
  @Authenticated()
  @Operation({
    operationId: 'requestEmailChange',
    summary: 'Request an email change verification code',
    description:
      'Queues a 6-digit verification email for the new address. Only customers can change ' +
      'their own email (403 FORBIDDEN for staff, manager and admin). Returns 422 ' +
      'USER.EMAIL_UNCHANGED when newEmail matches the current email, 429 ' +
      'AUTH.OTP_RESEND_TOO_SOON during the 60-second resend cooldown, and 503 ' +
      'SERVICE_UNAVAILABLE when the OTP store is unavailable or the notification service does ' +
      'not confirm it accepted the email request. Does not reveal whether newEmail is already ' +
      'registered.',
    status: 202,
    errors: [403, 422, 503],
  })
  async requestEmailChange(
    @CurrentUser() { userId, role }: AuthContext,
    @Body() { newEmail }: RequestEmailChangeDto,
    @Req() req: Request,
  ): Promise<void> {
    await this.emailChanges.requestChange({
      userId,
      role,
      newEmail,
      requestId: req.id ? String(req.id) : undefined,
    });
  }

  @Post('email/confirm')
  @ApiSurface('user')
  @Authenticated()
  @Operation({
    operationId: 'confirmEmailChange',
    summary: 'Confirm my new email address',
    description:
      'Verifies the 6-digit code sent to the new email, checks that the address is still free ' +
      '(409 USER.EMAIL_TAKEN otherwise), updates the email while keeping emailVerified true, ' +
      'and returns the updated profile. Only customers can change their own email (403 ' +
      'FORBIDDEN for staff, manager and admin). Returns 422 AUTH.OTP_INVALID or ' +
      'AUTH.OTP_ATTEMPTS_EXCEEDED for bad codes, and 503 SERVICE_UNAVAILABLE when the OTP ' +
      'store is unavailable.',
    response: MeDto,
    errors: [403, 409, 422, 503],
  })
  async confirmEmailChange(
    @CurrentUser() { userId, role }: AuthContext,
    @Body() { code }: ConfirmEmailChangeDto,
  ) {
    return MeDto.from(await this.emailChanges.confirmChange({ userId, role, code }));
  }
}
