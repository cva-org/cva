import { Body, Controller, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RateLimit } from '@repo/backend';
import type { Request, Response } from 'express';
import { Public } from '#/common/auth/index.js';
import { Operation } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { AUTH_RATE_LIMITS, clientInfo, logFailure, requestIdOf } from './auth-request.js';
import {
  RegisterBodyDto,
  RegisteredEmailDto,
  ResendVerificationBodyDto,
  VerifyEmailBodyDto,
} from './dto/registration.dto.js';
import { AccessTokenDto } from './dto/sign-in.dto.js';
import { RefreshCookies, SetsRefreshCookie } from './refresh-cookies.js';
import { RegistrationService } from './registration.service.js';

@ApiTags('Auth')
@ApiSurface('user')
@Controller('auth')
export class AuthRegistrationController {
  constructor(
    private readonly registration: RegistrationService,
    private readonly cookies: RefreshCookies,
  ) {}

  @Post('register')
  @Public()
  @RateLimit(...AUTH_RATE_LIMITS.register)
  @Operation({
    operationId: 'register',
    summary: 'Register a customer account',
    description:
      'Creates an unverified customer account (or updates the name and password of an existing ' +
      'unverified account) and sends a 6-digit verification code by email. Returns 409 ' +
      'USER.EMAIL_TAKEN when the email is already verified, 429 AUTH.OTP_RESEND_TOO_SOON during ' +
      'the 60-second resend cooldown, and 503 SERVICE_UNAVAILABLE when Redis is unavailable ' +
      'or the notification service does not confirm it accepted the email request.',
    status: 201,
    response: RegisteredEmailDto,
    errors: [409, 503],
  })
  async register(
    @Body() { email, password, fullName }: RegisterBodyDto,
    @Req() req: Request,
  ): Promise<RegisteredEmailDto> {
    const result = await this.registration
      .register({ email, password, fullName, requestId: requestIdOf(req) })
      .catch(logFailure(req, 'registration failed'));
    return RegisteredEmailDto.from(result);
  }

  @Post('verify-email')
  @Public()
  @RateLimit(...AUTH_RATE_LIMITS.verifyEmail)
  @Operation({
    operationId: 'verifyEmail',
    summary: 'Verify an email address with a 6-digit code and sign in',
    description:
      'Marks the customer email verified, returns an access token, and sets the refresh token ' +
      'as an HttpOnly cookie. Unknown or already-verified emails return 422 AUTH.OTP_INVALID ' +
      'just like a wrong code; five wrong attempts return 422 AUTH.OTP_ATTEMPTS_EXCEEDED; ' +
      'banned accounts return 403 AUTH.ACCOUNT_BANNED.',
    status: 200,
    response: AccessTokenDto,
    errors: [403, 422, 503],
  })
  @SetsRefreshCookie()
  async verifyEmail(
    @Body() { email, code }: VerifyEmailBodyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccessTokenDto> {
    const result = await this.registration
      .verifyEmail({ email, code, client: clientInfo(req) })
      .catch(logFailure(req, 'email verification failed'));
    this.cookies.set(req, res, result);
    return AccessTokenDto.from(result);
  }

  @Post('verify-email/resend')
  @Public()
  @RateLimit(...AUTH_RATE_LIMITS.resendVerification)
  @Operation({
    operationId: 'resendVerificationEmail',
    summary: 'Resend the email verification code',
    description:
      'Sends a new 6-digit verification code when the email belongs to an unverified account. ' +
      'Unknown or already-verified emails still return 202 without sending anything. Returns ' +
      '429 AUTH.OTP_RESEND_TOO_SOON during the 60-second cooldown and 503 SERVICE_UNAVAILABLE ' +
      'when Redis is unavailable.',
    status: 202,
    errors: [503],
  })
  async resendVerification(
    @Body() { email }: ResendVerificationBodyDto,
    @Req() req: Request,
  ): Promise<void> {
    await this.registration
      .resendVerification({ email, requestId: requestIdOf(req) })
      .catch(logFailure(req, 'verification email resend failed'));
  }
}
