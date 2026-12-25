import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SEAT_TYPE_CODE_MAX_LENGTH, SEAT_TYPE_CODE_PATTERN } from '@repo/contracts';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength, ValidateBy, ValidateIf } from 'class-validator';

export const SEARCH_MAX_LENGTH = 100;
export const SLUG_MAX_LENGTH = 200;
export const CINEMA_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The field may be left out. Unlike `IsOptional`, `null` is not accepted. */
export function MayBeAbsent() {
  return ValidateIf((_body, value) => value !== undefined);
}

/** Sent as null or a value; leaving it out still fails. */
export function MayBeNull() {
  return ValidateIf((_body, value) => value !== null);
}

export function Trimmed() {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
}

/** PostgreSQL returns lower-case UUIDs, and services compare them as text. */
export function LowerCase() {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.toLowerCase() : value,
  );
}

/** PostgreSQL text rejects NUL. */
export function NoNulCharacter() {
  return ValidateBy({
    name: 'noNulCharacter',
    validator: {
      validate: (value: unknown) => typeof value === 'string' && !value.includes('\0'),
      defaultMessage: () => 'Must not contain a NUL character',
    },
  });
}

/** Trimmed, non-empty and free of NUL. */
export function TextRules(max: number) {
  return applyDecorators(Trimmed(), IsString(), IsNotEmpty(), MaxLength(max), NoNulCharacter());
}

export function RequiredText(max: number) {
  return applyDecorators(
    ApiProperty({ type: String, minLength: 1, maxLength: max }),
    TextRules(max),
  );
}

export function OptionalText(max: number, description?: string) {
  return applyDecorators(
    ApiPropertyOptional({ type: String, minLength: 1, maxLength: max, description }),
    MayBeAbsent(),
    TextRules(max),
  );
}

export function SlugRules() {
  return applyDecorators(
    Trimmed(),
    IsString(),
    MaxLength(SLUG_MAX_LENGTH),
    Matches(CINEMA_SLUG_PATTERN, {
      message: 'Use lower-case letters, digits and single hyphens',
    }),
  );
}

export function SeatTypeCodeField(description?: string) {
  return applyDecorators(
    ApiProperty({
      type: String,
      maxLength: SEAT_TYPE_CODE_MAX_LENGTH,
      pattern: SEAT_TYPE_CODE_PATTERN.source,
      description,
    }),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim().toUpperCase() : value,
    ),
    IsString(),
    MaxLength(SEAT_TYPE_CODE_MAX_LENGTH),
    Matches(SEAT_TYPE_CODE_PATTERN),
  );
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
      defaultMessage: () => 'Send at least one field',
    },
  });
}

const ISO_MILLISECONDS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** The exact text the API returns for a timestamp: UTC with three decimals. */
export function IsIsoTimestamp({ nullable = false } = {}) {
  return ValidateBy({
    name: 'isIsoTimestamp',
    validator: {
      validate: (value: unknown) => {
        if (nullable && value === null) return true;
        if (typeof value !== 'string' || !ISO_MILLISECONDS.test(value)) return false;
        const date = new Date(value);
        return !Number.isNaN(date.getTime()) && date.toISOString() === value;
      },
      defaultMessage: () => 'Invalid ISO datetime',
    },
  });
}
