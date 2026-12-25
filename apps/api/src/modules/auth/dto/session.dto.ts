import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import type { AuthSession } from '../auth.model.js';
import { parseDeviceName } from '../user-agent.js';

@ApiSchema({ name: 'Session' })
export class SessionDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, example: 'Chrome on Windows' })
  device!: string;

  @ApiProperty({ type: String, nullable: true })
  ipAddress!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  lastUsedAt!: string;

  @ApiProperty({ type: Boolean })
  current!: boolean;

  static from(session: AuthSession, currentSessionId: string): SessionDto {
    return Object.assign(new SessionDto(), {
      id: session.id,
      device: parseDeviceName(session.userAgent),
      ipAddress: session.ipAddress,
      createdAt: session.createdAt.toISOString(),
      lastUsedAt: session.lastRefreshedAt.toISOString(),
      current: session.id === currentSessionId,
    });
  }
}
