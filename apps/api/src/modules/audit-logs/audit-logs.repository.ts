import { Injectable } from '@nestjs/common';
import type { JsonValue } from '@prisma/orm-framework/contract/types';
import type { Page } from '@repo/contracts';
import { toOffset } from '#/common/requests/index.js';
import { Database, type Tx } from '#/database/database.service.js';
import type { AuditLog, ListAuditLogsParams, NewAuditLog } from './audit-logs.model.js';

const COLUMNS = [
  'id',
  'actor_id',
  'action',
  'target_type',
  'target_id',
  'target_key',
  'cinema_id',
  'changes',
  'reason',
  'ip_address',
  'request_id',
  'created_at',
] as const;

/** Append-only: no update or delete. */
@Injectable()
export class AuditLogsRepository {
  constructor(private readonly db: Database) {}

  async createMany(tx: Tx, logs: NewAuditLog[]): Promise<void> {
    await tx.execute(
      tx.sql.api.audit_logs
        .insert(
          logs.map((log) => ({
            actor_id: log.actorId,
            action: log.action,
            target_type: log.targetType,
            target_id: log.targetId ?? null,
            target_key: log.targetKey ?? null,
            cinema_id: log.cinemaId ?? null,
            // Left out when empty: a `null` value could be stored as JSON null.
            ...(log.changes && { changes: log.changes as JsonValue }),
            reason: log.reason ?? null,
            ip_address: log.ipAddress ?? null,
            request_id: log.requestId ?? null,
          })),
        )
        .build(),
    );
  }

  /** Newest first. */
  async list(query: ListAuditLogsParams): Promise<Page<AuditLog>> {
    const { client } = this.db;
    const { limit, offset } = toOffset(query);
    const { from, to, ...exact } = query;
    const equals = {
      actor_id: exact.actorId,
      action: exact.action,
      target_type: exact.targetType,
      target_id: exact.targetId,
    } as const;
    const logs = client.sql.api.audit_logs;
    let rows = logs.select(...COLUMNS);
    let count = logs.select('total', (_f, fns) => fns.count());
    for (const column of ['actor_id', 'action', 'target_type', 'target_id'] as const) {
      const value = equals[column];
      if (!value) continue;
      rows = rows.where((f, fns) => fns.eq(f[column], value));
      count = count.where((f, fns) => fns.eq(f[column], value));
    }
    if (from) {
      rows = rows.where((f, fns) => fns.gte(f.created_at, from));
      count = count.where((f, fns) => fns.gte(f.created_at, from));
    }
    if (to) {
      // Include the full millisecond represented by `to`.
      const nextMillisecond = new Date(to.getTime() + 1);
      rows = rows.where((f, fns) => fns.lt(f.created_at, nextMillisecond));
      count = count.where((f, fns) => fns.lt(f.created_at, nextMillisecond));
    }

    const [items, [total]] = await Promise.all([
      client.query(
        rows
          .orderBy('created_at', { direction: 'desc' })
          // `id` last keeps paging stable.
          .orderBy('id', { direction: 'asc' })
          .limit(limit)
          .offset(offset)
          .build(),
      ),
      client.query(count.build()),
    ]);
    return {
      items: items.map((row) => ({
        id: row.id,
        actorId: row.actor_id,
        action: row.action as AuditLog['action'],
        targetType: row.target_type as AuditLog['targetType'],
        targetId: row.target_id,
        targetKey: row.target_key,
        cinemaId: row.cinema_id,
        changes: row.changes as AuditLog['changes'],
        reason: row.reason,
        ipAddress: row.ip_address,
        requestId: row.request_id,
        createdAt: row.created_at,
      })),
      page: query.page,
      limit: query.limit,
      total: total?.total ?? 0,
    };
  }
}
