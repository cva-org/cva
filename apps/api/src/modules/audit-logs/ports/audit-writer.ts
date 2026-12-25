import type { Tx } from '#/database/database.service.js';
import type { NewAuditLog } from '../audit-logs.model.js';

/** Takes the transaction of the action: if logging fails, the action rolls back too. */
export abstract class AuditWriter {
  abstract record(tx: Tx, log: NewAuditLog): Promise<void>;
}
