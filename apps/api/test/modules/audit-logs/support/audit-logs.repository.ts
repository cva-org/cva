import type { Tx } from '#/database/database.service.js';
import type { AuditLog, NewAuditLog } from '#/modules/audit-logs/audit-logs.model.js';
import type { AuditLogsRepository } from '#/modules/audit-logs/audit-logs.repository.js';

type Created = { tx: Tx; log: NewAuditLog };

/** Remembers each created log with the transaction it was written in. */
export function createFakeAuditLogsRepository(items: AuditLog[] = []) {
  const created: Created[] = [];
  const repository = {
    createMany: async (tx: Tx, logs: NewAuditLog[]) =>
      void created.push(...logs.map((log) => ({ tx, log }))),
    list: async ({ page, limit }: { page: number; limit: number }) => ({
      items,
      page,
      limit,
      total: items.length,
    }),
  } as unknown as AuditLogsRepository;
  return { created, repository };
}
