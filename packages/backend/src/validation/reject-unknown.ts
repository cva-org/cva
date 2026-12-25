import { getMetadataStorage } from 'class-validator';
import type { ErrorDetail } from '@repo/contracts';

const REJECT_UNKNOWN = Symbol('validation:reject-unknown');

/** Unknown fields of this DTO class answer 400; without it they are dropped. */
export const RejectUnknown = (): ClassDecorator => (target) => {
  Reflect.defineMetadata(REJECT_UNKNOWN, true, target);
};

/** Walks a transformed DTO, so nested classes with `@RejectUnknown()` are checked too. */
export function unknownFields(value: unknown, path = ''): ErrorDetail[] {
  if (typeof value !== 'object' || value === null) return [];
  if (Array.isArray(value)) {
    return value.flatMap((item, index) => unknownFields(item, join(path, String(index))));
  }
  const target = value.constructor;
  const known = Reflect.getMetadata(REJECT_UNKNOWN, target) ? knownFields(target) : undefined;
  return Object.entries(value).flatMap(([key, child]) =>
    known && !known.has(key)
      ? [{ field: join(path, key), message: 'Unknown field', code: 'unrecognized_keys' }]
      : unknownFields(child, join(path, key)),
  );
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-function-type -- class-validator's own type
function knownFields(target: Function): Set<string> {
  const metadata = getMetadataStorage().getTargetValidationMetadatas(target, '', true, false);
  return new Set(metadata.map(({ propertyName }) => propertyName));
}

const join = (path: string, key: string) => (path ? `${path}.${key}` : key);
