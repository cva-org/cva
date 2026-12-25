import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional, type ApiPropertyOptions } from '@nestjs/swagger';
import { ValidationException } from '@repo/backend';
import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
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

/** An empty PATCH body is a validation error of the whole body, not of one field. */
export function requireAnyField(body: object): void {
  if (Object.values(body).some((value) => value !== undefined)) return;
  throw new ValidationException({
    details: [{ message: 'Send at least one field', code: 'custom' }],
  });
}
