import type { Type } from '@nestjs/common';

/** Key of `@ApiSchema()`; the package does not export its metadata names. */
const API_SCHEMA = 'swagger/apiSchema';

/** Schemas are published without the `Dto` suffix. */
export function publicSchemaName(name: string): string {
  return name.replace(/Dto$/, '');
}

export function schemaNameOf(dto: Type<unknown>): string {
  const metadata = Reflect.getOwnMetadata(API_SCHEMA, dto) as { name?: string }[] | undefined;
  return publicSchemaName(metadata?.at(-1)?.name ?? dto.name);
}
