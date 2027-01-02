import { type ArgumentMetadata, Injectable, type PipeTransform } from '@nestjs/common';
import type { ErrorDetail } from '@repo/contracts';
import { type ClassConstructor, plainToInstance } from 'class-transformer';
import { validate, type ValidationError } from 'class-validator';
import { ValidationException } from '../errors/index.js';
import { unknownFields } from './reject-unknown.js';

const BUILT_IN: readonly unknown[] = [String, Number, Boolean, Array, Object];

/** Turns request parts into DTO instances; broken rules answer 400 VALIDATION with dotted paths. */
@Injectable()
export class RequestValidationPipe implements PipeTransform {
  async transform(value: unknown, { metatype, type }: ArgumentMetadata): Promise<unknown> {
    if (!metatype || type === 'custom' || BUILT_IN.includes(metatype)) return value;

    const plain = value ?? {};
    if (typeof plain !== 'object' || Array.isArray(plain)) {
      throw new ValidationException({
        details: [{ message: 'Expected an object', code: 'invalid_type' }],
      });
    }
    return validateDto(metatype as ClassConstructor<object>, plain);
  }
}

/** Also for values outside a controller, such as an answer of another service. */
export async function validateDto<T extends object>(
  dto: ClassConstructor<T>,
  plain: object,
): Promise<T> {
  const { instance, unknown } = read(dto, plain);
  const errors = await validate(instance, {
    whitelist: true,
    forbidUnknownValues: false,
    validationError: { target: false, value: false },
  });
  const details = [...errors.flatMap((error) => toDetails(error)), ...unknown];
  if (details.length > 0) throw new ValidationException({ details });
  return instance;
}

function read<T extends object>(dto: ClassConstructor<T>, plain: object) {
  try {
    const instance = plainToInstance(dto, plain);
    return { instance, unknown: unknownFields(instance) };
  } catch (cause) {
    // Hostile input: a `constructor` field, or nesting deep enough to overflow the stack.
    throw new ValidationException({
      details: [{ message: 'Malformed value', code: 'invalid_type' }],
      cause,
    });
  }
}

/** One detail per field: the type rule first, since the others fail with it. */
export function toDetails(error: ValidationError, parent = ''): ErrorDetail[] {
  const field = parent ? `${parent}.${error.property}` : error.property;
  const rules = Object.entries(error.constraints ?? {});
  const first = rules.find(([rule]) => TYPE_RULES.has(rule)) ?? rules[0];
  const own = first ? [{ field, message: first[1], code: first[0] }] : [];
  return [...own, ...(error.children ?? []).flatMap((child) => toDetails(child, field))];
}

const TYPE_RULES = new Set([
  'isDefined',
  'isString',
  'isNumber',
  'isInt',
  'isBoolean',
  'isArray',
  'isObject',
  'nestedValidation',
]);
