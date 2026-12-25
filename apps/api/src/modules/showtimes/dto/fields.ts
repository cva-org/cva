import { applyDecorators } from '@nestjs/common';
import { IsUUID, ValidateBy } from 'class-validator';
import { LowerCase } from '#/modules/users/dto/fields.js';

const DATE = String.raw`\d{4}-\d{2}-\d{2}`;
const ISO_DATE = new RegExp(`^${DATE}$`);
const ISO_INSTANT = new RegExp(
  String.raw`^(${DATE})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$`,
);

function isCalendarDate(value: string) {
  if (!ISO_DATE.test(value)) return false;
  const time = Date.parse(value);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

/** Lowercase, so ids match the PostgreSQL keys used in maps. */
export function UuidField(options?: { each?: boolean }) {
  return applyDecorators(...(options?.each ? [] : [LowerCase()]), IsUUID(undefined, options));
}

function businessDateProblem(value: unknown): string | undefined {
  if (typeof value !== 'string' || !isCalendarDate(value)) return 'Invalid ISO date';
  // PostgreSQL has no year 0000.
  return value.startsWith('0000') ? 'Year must be 0001 or later' : undefined;
}

/** `YYYY-MM-DD`. */
export function IsBusinessDate() {
  return ValidateBy({
    name: 'isBusinessDate',
    validator: {
      validate: (value: unknown) => businessDateProblem(value) === undefined,
      defaultMessage: (args) => businessDateProblem(args?.value) ?? '',
    },
  });
}

/** ISO date and time with `Z` or a UTC offset. */
export function IsInstant() {
  return ValidateBy({
    name: 'isInstant',
    validator: {
      validate: (value: unknown) => {
        const date = typeof value === 'string' ? ISO_INSTANT.exec(value)?.[1] : undefined;
        return date !== undefined && isCalendarDate(date) && !date.startsWith('0000');
      },
      defaultMessage: () => 'Invalid timestamp',
    },
  });
}

/** Compares the field with the rest of the body; other rules report a malformed value. */
export function Satisfies<T extends object>(check: (body: T) => boolean, message: string) {
  return ValidateBy({
    name: 'satisfies',
    validator: {
      validate: (_value: unknown, args) => check(args?.object as T),
      defaultMessage: () => message,
    },
  });
}
