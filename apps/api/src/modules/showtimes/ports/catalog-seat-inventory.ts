import type { ScreeningSeatInventory } from '#/modules/cinemas/layouts/layouts.model.js';

/** Implemented by the cinemas module. */
export abstract class CatalogSeatInventory {
  abstract getScreeningInventory(showtimeId: string): Promise<ScreeningSeatInventory>;
}
