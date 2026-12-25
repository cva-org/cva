import type { Tx } from '#/database/database.service.js';
import type { ShowtimeUsage } from './cinema-showtime-usage.js';

export abstract class RoomShowtimeUsage {
  abstract scheduledVersionIds(tx: Tx, roomId: string): Promise<string[]>;
  abstract byRoomIds(tx: Tx, ids: readonly string[]): Promise<Map<string, ShowtimeUsage>>;
}
