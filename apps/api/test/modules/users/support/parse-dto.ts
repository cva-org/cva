import { ValidationException, validateDto } from '@repo/backend';

type Dto<T> = new () => T;

/** The parsed value, or the names of the rejected fields. */
export async function parseDto<T extends object>(dto: Dto<T>, plain: object) {
  try {
    return { success: true, data: await validateDto(dto, plain), fields: [] };
  } catch (err) {
    if (!(err instanceof ValidationException)) throw err;
    return { success: false, data: undefined, fields: err.details?.map(({ field }) => field) };
  }
}
