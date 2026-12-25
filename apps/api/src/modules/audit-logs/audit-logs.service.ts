import { Injectable } from '@nestjs/common';
import type { Page } from '@repo/contracts';
import type { Tx } from '#/database/database.service.js';
import type { AuditLog, ListAuditLogsParams, NewAuditLog } from './audit-logs.model.js';
import { AuditLogsRepository } from './audit-logs.repository.js';
import { AuditActors, type AuditActor } from './ports/audit-actors.js';
import type { AuditWriter } from './ports/audit-writer.js';
import type { BatchAuditWriter } from './ports/batch-audit-writer.js';

export type AuditLogWithActor = AuditLog & { actor: AuditActor };

@Injectable()
export class AuditLogsService implements AuditWriter, BatchAuditWriter {
  constructor(
    private readonly logs: AuditLogsRepository,
    private readonly actors: AuditActors,
  ) {}

  async record(tx: Tx, log: NewAuditLog): Promise<void> {
    await this.logs.createMany(tx, [log]);
  }

  async recordMany(tx: Tx, logs: NewAuditLog[]): Promise<void> {
    await this.logs.createMany(tx, logs);
  }

  async list(query: ListAuditLogsParams): Promise<Page<AuditLogWithActor>> {
    const page = await this.logs.list(query);
    // One call for the whole page.
    const actors = await this.actors.byIds([...new Set(page.items.map((log) => log.actorId))]);
    return {
      ...page,
      items: page.items.map((log) => {
        const actor = actors.get(log.actorId);
        // `actor_id` is a foreign key and users are never deleted.
        if (!actor) throw new Error(`Audit log ${log.id} has no actor`);
        return { ...log, actor };
      }),
    };
  }
}
