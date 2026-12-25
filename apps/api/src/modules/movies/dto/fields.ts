import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, type ApiPropertyOptions } from '@nestjs/swagger';
import { ValidationException } from '@repo/backend';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  NotContains,
  ValidateBy,
  ValidateIf,
} from 'class-validator';

export type FieldOptions = {
  /** May be left out; null is still refused unless `nullable`. */
  optional?: boolean;
  nullable?: boolean;
  description?: string;
};

/** Presence rules and the OpenAPI entry shared by the field decorators below. */
export function Field(
  schema: ApiPropertyOptions,
  { optional, nullable, description }: FieldOptions = {},
) {
  const options = {
    ...schema,
    ...(nullable ? { nullable } : {}),
    ...(description ? { description } : {}),
  } as ApiPropertyOptions;
  const presence = [
    optional && nullable && IsOptional(),
    optional && !nullable && ValidateIf((_body, value) => value !== undefined),
    !optional && nullable && ValidateIf((_body, value) => value !== null),
  ].filter((decorator) => decorator !== false && decorator !== undefined);
  return applyDecorators(
    optional ? ApiPropertyOptional(options) : ApiProperty(options),
    ...presence,
  );
}

const trim = (value: unknown) => (typeof value === 'string' ? value.trim() : value);

export function Trim() {
  return Transform(({ value }: { value: unknown }) => trim(value));
}

/** PostgreSQL text rejects NUL. */
export function NoNul() {
  return NotContains('\0', { message: 'Must not contain a NUL character' });
}

/** Trimmed, non-empty text. */
export function TextField(max: number, options: FieldOptions = {}) {
  return applyDecorators(
    Field({ type: String, minLength: 1, maxLength: max }, options),
    Trim(),
    IsString(),
    IsNotEmpty(),
    MaxLength(max),
    NoNul(),
  );
}

export function HttpUrlField(options: FieldOptions = {}) {
  return applyDecorators(
    Field({ type: String, format: 'uri', maxLength: 2048 }, options),
    Trim(),
    ValidateBy({
      name: 'isHttpUrl',
      validator: { validate: isHttpUrl, defaultMessage: () => 'Invalid URL' },
    }),
    MaxLength(2048),
  );
}

function isHttpUrl(value: unknown): boolean {
  if (typeof value !== 'string' || !URL.canParse(value)) return false;
  return /^https?:$/.test(new URL(value).protocol);
}

/** A list of distinct trimmed names, order kept. */
export function NamesField() {
  return applyDecorators(
    Field(
      { type: String, isArray: true, minLength: 1, maxLength: 100, maxItems: 50 },
      { optional: true, description: 'Display order is kept.' },
    ),
    Transform(({ value }: { value: unknown }) => (Array.isArray(value) ? value.map(trim) : value)),
    IsArray(),
    ArrayMaxSize(50),
    ArrayUnique({ message: 'Must not repeat a name' }),
    IsString({ each: true }),
    IsNotEmpty({ each: true }),
    MaxLength(100, { each: true }),
    NotContains('\0', { each: true, message: 'Must not contain a NUL character' }),
  );
}

/** A real calendar date. PostgreSQL has no year 0000. */
export function DateField(options: FieldOptions = {}) {
  return applyDecorators(
    Field({ type: String, format: 'date' }, options),
    ValidateBy({
      name: 'isCalendarDate',
      validator: { validate: isCalendarDate, defaultMessage: () => 'Invalid ISO date' },
    }),
    Matches(/^(?!0000)/, { message: 'Year must be 0001 or later' }),
  );
}

function isCalendarDate(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** An empty PATCH body is a validation error of the whole body, not of one field. */
export function requireAnyField(body: object): void {
  if (Object.values(body).some((value) => value !== undefined)) return;
  throw new ValidationException({
    details: [{ message: 'Send at least one field', code: 'custom' }],
  });
}
