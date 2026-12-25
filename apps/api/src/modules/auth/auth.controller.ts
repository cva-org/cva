import { Body, Controller, Post, Req, Res } from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { RateLimit } from '@repo/backend';
import type { Request, Response } from 'express';
import type { AuthContext } from '#/common/auth/auth-context.js';
import { Authenticated, CurrentUser, Public } from '#/common/auth/index.js';
import { Operation } from '#/common/openapi/api-operation.js';
import { SECURITY_SCHEME } from '#/common/openapi/security.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { AUTH_RATE_LIMITS, clientInfo, logFailure } from './auth-request.js';
import { InvalidRefreshTokenException } from './auth.errors.js';
import { AuthService } from './auth.service.js';
import { AccessTokenDto, GoogleSignInBodyDto, LoginBodyDto } from './dto/sign-in.dto.js';
import { GoogleSignInService } from './google-sign-in.service.js';
import { ClearsRefreshCookie, RefreshCookies, SetsRefreshCookie } from './refresh-cookies.js';

@ApiTags('Auth')
@ApiSurface('user', 'admin', 'staff')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly google: GoogleSignInService,
    private readonly cookies: RefreshCookies,
  ) {}

  @Post('login')
  @Public()
  @RateLimit(...AUTH_RATE_LIMITS.login)
  @Operation({
    operationId: 'login',
    summary: 'Sign in with email and password',
    description:
      'Returns an access token and sets the refresh token as an HttpOnly cookie. ' +
      'Returns 401 AUTH.INVALID_CREDENTIALS for invalid credentials, or 403 ' +
      'AUTH.EMAIL_NOT_VERIFIED or AUTH.ACCOUNT_BANNED after verifying the password.',
    status: 200,
    response: AccessTokenDto,
    errors: [401, 403],
  })
  @SetsRefreshCookie()
  async login(
    @Body() { email, password, remember }: LoginBodyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccessTokenDto> {
    const result = await this.auth
      .login({ email, password, remember, client: clientInfo(req) })
      .catch(logFailure(req, 'login failed'));
    this.cookies.set(req, res, result);
    return AccessTokenDto.from(result);
  }

  @Post('google')
  @Public()
  @ApiSurface('user')
  @RateLimit(...AUTH_RATE_LIMITS.google)
  @Operation({
    operationId: 'signInWithGoogle',
    summary: 'Sign in or sign up with Google',
    description:
      'Takes the ID token from the Google button. Signs in the account linked to this Google ' +
      'account, links it to the account with the same email, or creates a customer account. ' +
      'Returns an access token and sets the refresh token as an HttpOnly cookie. ' +
      'Returns 422 AUTH.GOOGLE_TOKEN_INVALID or AUTH.GOOGLE_EMAIL_NOT_VERIFIED for a token ' +
      'that cannot be used, 403 AUTH.ACCOUNT_BANNED, 409 when another request changed the ' +
      'account at the same time (retry), and 503 when Google sign-in is not configured.',
    status: 200,
    response: AccessTokenDto,
    errors: [403, 409, 422, 503],
  })
  @SetsRefreshCookie()
  async googleSignIn(
    @Body() { credential, remember }: GoogleSignInBodyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccessTokenDto> {
    const result = await this.google
      .signIn({ credential, remember, client: clientInfo(req) })
      .catch(logFailure(req, 'google sign-in failed'));
    this.cookies.set(req, res, result);
    return AccessTokenDto.from(result);
  }

  @Post('refresh')
  @Public()
  @RateLimit(...AUTH_RATE_LIMITS.refresh)
  @Operation({
    operationId: 'refreshToken',
    summary: 'Get a new access token from the refresh cookie',
    description:
      'Rotates the refresh token. A refresh token sent a second time revokes its session. ' +
      'Requires an allowed Origin header. Invalid, expired or reused tokens return 401 AUTH.INVALID_REFRESH_TOKEN.',
    status: 200,
    response: AccessTokenDto,
    errors: [400, 401, 403],
  })
  @SetsRefreshCookie()
  @ApiSecurity(SECURITY_SCHEME.REFRESH_COOKIE)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccessTokenDto> {
    const result = await this.auth.refresh(this.cookies.read(req)).catch((err: unknown) => {
      if (err instanceof InvalidRefreshTokenException) this.cookies.clear(req, res);
      throw err;
    });
    this.cookies.set(req, res, result);
    return AccessTokenDto.from(result);
  }

  @Post('logout')
  @Public()
  @Operation({
    operationId: 'logout',
    summary: 'Sign out of this device',
    description:
      'Revokes the session of the refresh cookie and clears it. Requires an allowed Origin header.',
    status: 204,
    errors: [400, 403],
  })
  @ApiSecurity({})
  @ApiSecurity(SECURITY_SCHEME.REFRESH_COOKIE)
  @ClearsRefreshCookie()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(this.cookies.read(req));
    this.cookies.clear(req, res);
  }

  @Post('logout-all')
  @Authenticated()
  @Operation({
    operationId: 'logoutAll',
    summary: 'Sign out of every device',
    description:
      'Access tokens already issued stay valid until they expire (15 minutes). ' +
      'Clears the refresh cookie when it belongs to the caller.',
    status: 204,
    errors: [400],
  })
  @ClearsRefreshCookie()
  async logoutAll(
    @CurrentUser() { userId }: AuthContext,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logoutAll(userId);
    // The cookie may belong to another account signed in since.
    if (await this.auth.ownsRefreshToken(userId, this.cookies.read(req)))
      this.cookies.clear(req, res);
  }
}
