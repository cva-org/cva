/** A result read at `now`; the envelope carries that database time instead of its own. */
export class Snapshot<T> {
  private constructor(
    readonly value: T,
    readonly now: Date,
  ) {}

  static of<T>(value: T, now: Date): Snapshot<T> {
    return new Snapshot(value, now);
  }
}
