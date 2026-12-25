import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RateLimit } from '@repo/backend';
import type { Request } from 'express';
import type { AuthContext } from '#/common/auth/auth-context.js';
import { Authenticated, CurrentUser, Public } from '#/common/auth/index.js';
import { Operation } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { AUTH_RATE_LIMITS, logFailure, requestIdOf } from './auth-request.js';
import {
  ChangePasswordBodyDto,
  ForgotPasswordBodyDto,
  PasswordOptionsDto,
  ResetPasswordBodyDto,
} from './dto/password.dto.js';
import { PasswordService } from './password.service.js';

@ApiTags('Auth')
@ApiSurface('user', 'admin', 'staff')
@Controller('auth/password')
export class AuthPasswordController {
  constructor(private readonly password: PasswordService) {}

  @Post('change')
  @Authenticated()
  @RateLimit(...AUTH_RATE_LIMITS.changePassword)
  @Operation({
    operationId: 'changePassword',
    summary: 'Change my password',
    description:
      'Verifies the current password, sets a new 8–72 UTF-8 byte password, and revokes every ' +
      'other active session of the caller. Returns 422 AUTH.CURRENT_PASSWORD_INVALID when the ' +
      'current password is wrong, AUTH.PASSWORD_NOT_SET when the account only signs in with ' +
      'Google (use forgot password to set one), or AUTH.PASSWORD_UNCHANGED when the new ' +
      'password matches the current password.',
    status: 204,
    errors: [422],
  })
  async changePassword(
    @CurrentUser() { userId, sessionId }: AuthContext,
    @Body() { currentPassword, newPassword }: ChangePasswordBodyDto,
    @Req() req: Request,
  ): Promise<void> {
    await this.password
      .changePassword({ userId, sessionId, currentPassword, newPassword })
      .catch(logFailure(req, 'password change failed'));
  }

  @Get('options')
  @Authenticated()
  @Operation({
    operationId: 'getPasswordOptions',
    summary: 'Get password action for the current account',
    description:
      'Returns `change` when the account already has a password identity or `set_via_email` ' +
      'when it does not (for example Google-only sign-in). Read-only.',
    response: PasswordOptionsDto,
  })
  async getPasswordOptions(@CurrentUser() { userId }: AuthContext): Promise<PasswordOptionsDto> {
    return PasswordOptionsDto.from(await this.password.getOptions(userId));
  }

  @Post('forgot')
  @Public()
  @RateLimit(...AUTH_RATE_LIMITS.forgotPassword)
  @Operation({
    operationId: 'forgotPassword',
    summary: 'Request a password reset code',
    description:
      'Sends a 6-digit password reset code when the email belongs to an active account past ' +
      'its resend cooldown. Unknown, banned, or cooldown-throttled emails still return 202 ' +
      'without sending anything. Returns 429 TOO_MANY_REQUESTS when rate-limited and 503 ' +
      'SERVICE_UNAVAILABLE when Redis is unavailable.',
    status: 202,
    errors: [503],
  })
  async forgotPassword(
    @Body() { email }: ForgotPasswordBodyDto,
    @Req() req: Request,
  ): Promise<void> {
    await this.password
      .forgotPassword({ email, requestId: requestIdOf(req) })
      .catch(logFailure(req, 'forgot password request failed'));
  }

  @Post('reset')
  @Public()
  @RateLimit(...AUTH_RATE_LIMITS.resetPassword)
  @Operation({
    operationId: 'resetPassword',
    summary: 'Reset password with a 6-digit code',
    description:
      'Verifies the 6-digit code, sets or updates the password identity with a new 8–72 UTF-8 ' +
      'byte password, marks unverified emails as verified, and revokes every active session. ' +
      'Unknown or banned accounts return 422 AUTH.OTP_INVALID just like a wrong code; five ' +
      'wrong attempts return 422 AUTH.OTP_ATTEMPTS_EXCEEDED; Redis errors return 503 ' +
      'SERVICE_UNAVAILABLE.',
    status: 204,
    errors: [422, 503],
  })
  async resetPassword(
    @Body() { email, code, newPassword }: ResetPasswordBodyDto,
    @Req() req: Request,
  ): Promise<void> {
    await this.password
      .resetPassword({ email, code, newPassword })
      .catch(logFailure(req, 'password reset failed'));
  }
}
