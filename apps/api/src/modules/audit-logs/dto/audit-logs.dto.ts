import { ApiProperty, ApiPropertyOptional, ApiSchema } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDate, IsIn, IsUUID, ValidateBy, ValidateIf } from 'class-validator';
import { PageQueryDto } from '#/common/requests/index.js';
import {
  AUDIT_ACTIONS,
  AUDIT_TARGET_TYPES,
  type AuditAction,
  type AuditChanges,
  type AuditTargetType,
} from '../audit-logs.model.js';
import type { AuditLogWithActor } from '../audit-logs.service.js';

/** ISO 8601 with `Z` or an offset. */
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

const TIME_DESCRIPTION = 'ISO 8601 time with `Z` or an offset, inclusive.';

function MayBeAbsent() {
  return ValidateIf((_query, value) => value !== undefined);
}

function ToDate() {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && ISO_TIME.test(value) ? new Date(value) : value,
  );
}

function NotAfterTo() {
  return ValidateBy({
    name: 'notAfterTo',
    validator: {
      validate: (from: unknown, args) => {
        const { to } = args?.object as ListAuditLogsQueryDto;
        return !(from instanceof Date) || !(to instanceof Date) || !(from > to);
      },
      defaultMessage: () => 'Must not be after `to`',
    },
  });
}

export class ListAuditLogsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ type: String, format: 'uuid' })
  @MayBeAbsent()
  @IsUUID()
  actorId?: string;

  @ApiPropertyOptional({ type: String, enum: AUDIT_ACTIONS })
  @MayBeAbsent()
  @IsIn(AUDIT_ACTIONS)
  action?: AuditAction;

  @ApiPropertyOptional({ type: String, enum: AUDIT_TARGET_TYPES })
  @MayBeAbsent()
  @IsIn(AUDIT_TARGET_TYPES)
  targetType?: AuditTargetType;

  @ApiPropertyOptional({ type: String, format: 'uuid' })
  @MayBeAbsent()
  @IsUUID()
  targetId?: string;

  @ApiPropertyOptional({ type: String, format: 'date-time', description: TIME_DESCRIPTION })
  @MayBeAbsent()
  @ToDate()
  @IsDate({ message: 'Invalid ISO datetime' })
  @NotAfterTo()
  from?: Date;

  @ApiPropertyOptional({ type: String, format: 'date-time', description: TIME_DESCRIPTION })
  @MayBeAbsent()
  @ToDate()
  @IsDate({ message: 'Invalid ISO datetime' })
  to?: Date;
}

export class AuditLogActorDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, format: 'email' })
  email!: string;

  @ApiProperty({ type: String })
  fullName!: string;
}

@ApiSchema({ name: 'AuditLog' })
export class AuditLogDto {
  @ApiProperty({ type: String, format: 'uuid' })
  id!: string;

  @ApiProperty({ type: AuditLogActorDto })
  actor!: AuditLogActorDto;

  @ApiProperty({ type: String, enum: AUDIT_ACTIONS })
  action!: AuditAction;

  @ApiProperty({ type: String, enum: AUDIT_TARGET_TYPES })
  targetType!: AuditTargetType;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  targetId!: string | null;

  @ApiProperty({ type: String, nullable: true })
  targetKey!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  cinemaId!: string | null;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'array', items: {} },
    nullable: true,
    description: 'Changed fields as `{ field: [old, new] }`.',
    example: { fullName: ['An', 'Binh'] },
  })
  changes!: AuditChanges | null;

  @ApiProperty({ type: String, nullable: true })
  reason!: string | null;

  @ApiProperty({ type: String, nullable: true })
  ipAddress!: string | null;

  @ApiProperty({ type: String, nullable: true })
  requestId!: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: string;

  static from(log: AuditLogWithActor): AuditLogDto {
    return Object.assign(new AuditLogDto(), {
      id: log.id,
      actor: { id: log.actor.id, email: log.actor.email, fullName: log.actor.fullName },
      action: log.action,
      targetType: log.targetType,
      targetId: log.targetId,
      targetKey: log.targetKey,
      cinemaId: log.cinemaId,
      changes: log.changes,
      reason: log.reason,
      ipAddress: log.ipAddress,
      requestId: log.requestId,
      createdAt: log.createdAt.toISOString(),
    });
  }
}
