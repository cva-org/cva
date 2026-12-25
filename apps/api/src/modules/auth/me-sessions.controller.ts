import { Controller, Delete, Get, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthContext } from '#/common/auth/auth-context.js';
import { Authenticated, CurrentUser } from '#/common/auth/index.js';
import { Operation } from '#/common/openapi/api-operation.js';
import { ApiSurface } from '#/common/openapi/surface.decorator.js';
import { IdParamsDto } from '#/common/requests/index.js';
import { SessionDto } from './dto/session.dto.js';
import { SessionsService } from './sessions.service.js';

@ApiTags('Me')
@ApiSurface('user')
@Controller('me/sessions')
export class MeSessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Get()
  @Authenticated()
  @Operation({
    operationId: 'listMySessions',
    summary: 'List my active sessions',
    description:
      'Returns active signed-in devices of the caller, ordered from most recently used to oldest.',
    response: [SessionDto],
  })
  async list(@CurrentUser() { userId, sessionId }: AuthContext): Promise<SessionDto[]> {
    const active = await this.sessions.list(userId);
    return active.map((session) => SessionDto.from(session, sessionId));
  }

  @Delete(':id')
  @Authenticated()
  @Operation({
    operationId: 'revokeMySession',
    summary: 'Sign out of another device',
    description:
      'Revokes one active session belonging to the caller. ' +
      'Returns 404 AUTH.SESSION_NOT_FOUND when the session does not exist, belongs to another ' +
      'account or is no longer active, and 422 AUTH.CANNOT_REVOKE_CURRENT_SESSION for the ' +
      'current session (use POST /auth/logout instead).',
    status: 204,
    errors: [404, 422],
  })
  async revoke(
    @CurrentUser() { userId, sessionId: currentSessionId }: AuthContext,
    @Param() { id }: IdParamsDto,
  ): Promise<void> {
    await this.sessions.revoke({ userId, sessionId: id, currentSessionId });
  }
}
