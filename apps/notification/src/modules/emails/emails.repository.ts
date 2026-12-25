import { Injectable } from '@nestjs/common';
import type { EmailTemplate } from '@repo/backend';
import { Database, type Db } from '#/database/database.service.js';
import type {
  CreateOrFindOutboxResult,
  MarkOutboxFailedParams,
  MarkOutboxRetryParams,
  MarkOutboxSentParams,
  NewOutboxMessage,
  OutboxMessage,
  OutboxStatus,
} from './emails.model.js';

type OutboxRow = NonNullable<
  Awaited<ReturnType<Database['client']['orm']['notification']['OutboxMessage']['first']>>
>;
type JsonPayload = OutboxRow['payload'];

@Injectable()
export class EmailsRepository {
  constructor(private readonly db: Database) {}

  private outbox(db: Db = this.db.client) {
    return db.orm.notification.OutboxMessage;
  }

  /**
   * Inserts once per idempotency key. A concurrent insert with the same key waits on the unique
   * index until the first commits, then hits the conflict and reads the existing row, so every
   * caller gets the same id and only the creator delivers.
   */
  async createOrFind(message: NewOutboxMessage): Promise<CreateOrFindOutboxResult> {
    const [inserted] = await this.outbox().createAll(
      [
        {
          idempotencyKey: message.idempotencyKey,
          type: message.type,
          recipient: message.recipient,
          payload: message.payload as JsonPayload,
          status: 'pending',
          attempts: 0,
          availableAt: message.availableAt,
          createdAt: message.createdAt,
          updatedAt: message.createdAt,
        },
      ],
      { onConflict: 'skip', conflictOn: ['idempotencyKey'] },
    );
    if (inserted) return { message: toOutboxMessage(inserted), created: true };

    const existing = await this.findByKey(message.idempotencyKey);
    if (!existing) throw new Error('Outbox message missing after conflict');
    return { message: toOutboxMessage(existing), created: false };
  }

  private findByKey(idempotencyKey: string) {
    return this.outbox().where({ idempotencyKey }).first();
  }

  /**
   * Claims due pending messages under `FOR UPDATE SKIP LOCKED` and pushes `available_at` forward
   * so concurrent workers do not pick the same rows while SMTP delivery is in flight.
   */
  async claimDue(limit: number, now: Date, leaseUntil: Date): Promise<OutboxMessage[]> {
    if (limit <= 0) return [];

    return this.db.transaction(async (tx) => {
      const rows = await this.outbox(tx)
        .where({ status: 'pending' })
        .where((message) => message.availableAt.lte(now))
        .orderBy([(message) => message.availableAt.asc(), (message) => message.id.asc()])
        .limit(limit)
        .forUpdate({ skipLocked: true })
        .all();
      if (rows.length === 0) return [];

      const lease = { availableAt: leaseUntil, updatedAt: now };
      const ids = rows.map((row) => row.id);
      await this.outbox(tx)
        .where((message) => message.id.in(ids))
        .updateAndCount(lease);
      return rows.map((row) => toOutboxMessage({ ...row, ...lease }));
    });
  }

  async markRetry(params: MarkOutboxRetryParams): Promise<void> {
    await this.outbox().where({ id: params.id, status: 'pending' }).updateAndCount({
      attempts: params.attempts,
      lastError: params.lastError,
      availableAt: params.availableAt,
      updatedAt: params.updatedAt,
    });
  }

  markSent(params: MarkOutboxSentParams): Promise<void> {
    return this.finish({ ...params, status: 'sent' });
  }

  markFailed(params: MarkOutboxFailedParams): Promise<void> {
    return this.finish({ ...params, status: 'failed' });
  }

  private async finish(
    result:
      (MarkOutboxSentParams & { status: 'sent' }) | (MarkOutboxFailedParams & { status: 'failed' }),
  ): Promise<void> {
    const at = result.status === 'sent' ? result.sentAt : result.failedAt;
    const error = result.status === 'failed' ? result.lastError : null;
    await this.db.transaction(async (tx) => {
      const changed = await this.outbox(tx)
        .where({ id: result.id, status: 'pending' })
        .updateAndCount({
          status: result.status,
          payload: result.redactedPayload as JsonPayload,
          lastError: error,
          updatedAt: at,
          ...(result.status === 'sent' ? { sentAt: at } : { attempts: result.attempts }),
        });
      if (!changed) return;
      await tx.orm.notification.EmailLog.createAndCount(
        [
          {
            messageId: result.id,
            template: result.type,
            toEmail: result.recipient,
            status: result.status,
            providerMessageId: result.status === 'sent' ? result.providerMessageId : null,
            error,
            createdAt: at,
          },
        ],
        { onConflict: 'skip', conflictOn: ['messageId'] },
      );
    });
  }
}

function toOutboxMessage(row: OutboxRow): OutboxMessage {
  return {
    ...row,
    type: row.type as EmailTemplate,
    status: row.status as OutboxStatus,
    payload: row.payload as Record<string, unknown>,
  };
}
