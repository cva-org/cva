import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength, ValidateBy, ValidateIf } from 'class-validator';
import { todayInVietnam } from '#/common/calendar.js';

/** `0` or `+84`, then 9 digits. */
const VIETNAMESE_PHONE = /^(0|\+84)\d{9}$/;
const MIN_DATE_OF_BIRTH = '1900-01-01';
const FULL_NAME_MAX_LENGTH = 100;

/** The field may be left out. Unlike `IsOptional`, `null` is not accepted. */
export function MayBeAbsent() {
  return ValidateIf((_body, value) => value !== undefined);
}

/** The field may be left out or `null`. */
function MayBeAbsentOrNull() {
  return ValidateIf((_body, value) => value !== undefined && value !== null);
}

export function Trimmed() {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
}

export function LowerCase() {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  );
}

export function NoNulCharacter() {
  return ValidateBy({
    name: 'noNulCharacter',
    validator: {
      validate: (value: unknown) => typeof value === 'string' && !value.includes('\0'),
      defaultMessage: () => 'Must not contain a NUL character',
    },
  });
}

/** Fails when the body has none of the named fields. Unknown fields do not count. */
export function AtLeastOneOf(...fields: string[]) {
  return ValidateBy({
    name: 'atLeastOneOf',
    validator: {
      validate: (_value: unknown, args) => {
        const body = (args?.object ?? {}) as Record<string, unknown>;
        return fields.some((field) => body[field] !== undefined);
      },
      defaultMessage: () => `Send at least one of ${fields.join(', ')}`,
    },
  });
}

export function FullNameRules() {
  return applyDecorators(Trimmed(), IsString(), IsNotEmpty(), MaxLength(FULL_NAME_MAX_LENGTH));
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

function dateOfBirthProblem(value: unknown): string | undefined {
  if (typeof value !== 'string' || !isCalendarDate(value)) return 'Invalid ISO date';
  if (value < MIN_DATE_OF_BIRTH) return `Must not be before ${MIN_DATE_OF_BIRTH}`;
  if (value > todayInVietnam()) return 'Must not be in the future';
  return undefined;
}

function IsDateOfBirth() {
  return ValidateBy({
    name: 'isDateOfBirth',
    validator: {
      validate: (value: unknown) => dateOfBirthProblem(value) === undefined,
      defaultMessage: (args) => dateOfBirthProblem(args?.value) ?? '',
    },
  });
}

/** Profile fields of a PATCH body, the same rules for `/me` and for admins. */
export class ProfileFieldsDto {
  @ApiPropertyOptional({ type: String, minLength: 1, maxLength: FULL_NAME_MAX_LENGTH })
  @MayBeAbsent()
  @FullNameRules()
  fullName?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    pattern: VIETNAMESE_PHONE.source,
    description: 'Send `null` to clear.',
    example: '0901234567',
  })
  @MayBeAbsentOrNull()
  @Trimmed()
  @IsString()
  @Matches(VIETNAMESE_PHONE, { message: 'Must be 0 or +84 followed by 9 digits' })
  phone?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    description: '`YYYY-MM-DD`. Send `null` to clear.',
    example: '2000-02-29',
  })
  @MayBeAbsentOrNull()
  @IsDateOfBirth()
  dateOfBirth?: string | null;
}
