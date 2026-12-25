import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Expose, Transform } from 'class-transformer';
import { IsArray, IsIn } from 'class-validator';

export const SORT_ORDERS = ['asc', 'desc'] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

/** `createdAt:desc` for field `createdAt`. */
export type SortValue<F extends string> = `${F}:${SortOrder}`;

export function sortValues<F extends string>(fields: readonly F[]): SortValue<F>[] {
  return fields.flatMap((field) => SORT_ORDERS.map((order): SortValue<F> => `${field}:${order}`));
}

/** `?sort=createdAt:desc&sort=email:asc`; one value arrives as a string. */
export function parseSort(value: unknown, fallback: readonly string[] = []): unknown {
  if (value === undefined) return [...fallback];
  return typeof value === 'string' ? [value] : value;
}

/** A `sort` query field: `@SortField(FIELDS, ['createdAt:desc']) sort: SortValue<Field>[] = [...]`. */
export function SortField<F extends string>(
  fields: readonly F[],
  fallback: readonly SortValue<F>[],
) {
  const values = sortValues(fields);
  return applyDecorators(
    ApiPropertyOptional({
      type: 'array',
      items: { type: 'string', enum: values },
      example: [...fallback],
    }),
    // Without it, the transform does not run when `sort` is absent.
    Expose(),
    Transform(({ value }: { value: unknown }) => parseSort(value, fallback)),
    IsArray(),
    IsIn(values, { each: true }),
  );
}

/** `columns` maps API fields to columns. */
export function toOrderBy<F extends string, C extends string>(
  sort: readonly SortValue<F>[],
  columns: Record<F, C>,
) {
  return sort.map((value) => {
    const [field, order] = value.split(':') as [F, SortOrder];
    return { column: columns[field], order };
  });
}
