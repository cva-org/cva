import type { Tx } from '#/database/database.service.js';
import type { NewAuditLog } from '../audit-logs.model.js';

/** Same as `AuditWriter`, for actions that touch several targets. */
export abstract class BatchAuditWriter {
  abstract recordMany(tx: Tx, logs: NewAuditLog[]): Promise<void>;
}
