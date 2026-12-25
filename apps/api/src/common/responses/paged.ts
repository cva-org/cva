import type { Page } from '@repo/contracts';

/** A page returned by a controller; the interceptor turns it into `data` and `meta`. */
export class Paged<T> implements Page<T> {
  private constructor(
    readonly items: T[],
    readonly page: number,
    readonly limit: number,
    readonly total: number,
  ) {}

  static of<T>(
    items: T[],
    total: number,
    { page, limit }: { page: number; limit: number },
  ): Paged<T> {
    return new Paged(items, page, limit, total);
  }
}
