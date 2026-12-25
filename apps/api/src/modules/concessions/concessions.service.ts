import { diffChanges } from '#/modules/audit-logs/diff-changes.js';
import { AuditWriter } from '#/modules/audit-logs/ports/audit-writer.js';
import type { AuditContext } from '#/modules/audit-logs/audit-logs.model.js';
import { Injectable } from '@nestjs/common';
import { constraintTransaction, type ConstraintErrors } from '@repo/backend/database';
import { Database } from '#/database/database.service.js';
import { ConcessionException, type ConcessionErrorCode } from './concessions.errors.js';
import {
  CONCESSION_EDITABLE_FIELDS,
  normalizeConcessionCode,
  type Concession,
  type ConcessionChanges,
  type ListConcessionsParams,
  type NewConcession,
} from './concessions.model.js';
import { ConcessionsRepository } from './concessions.repository.js';

/** Constraint names from the catalog migrations. */
const CONSTRAINT_ERRORS = {
  '23505': {
    concessions_code_key: ['CONCESSION.CODE_TAKEN', 'Concession code is already in use', 'code'],
  },
  '23503': {
    order_concessions_concession_id_fkey: [
      'CONCESSION.IN_USE',
      'This concession belongs to an order',
    ],
    cinema_concessions_concession_id_fkey: [
      'CONCESSION.IN_USE',
      'Remove cinema concession offerings before deleting this concession',
    ],
  },
} as const satisfies ConstraintErrors<ConcessionErrorCode>;

const write = constraintTransaction(CONSTRAINT_ERRORS, ConcessionException);

@Injectable()
export class ConcessionsService {
  constructor(
    private readonly db: Database,
    private readonly concessions: ConcessionsRepository,
    private readonly audit: AuditWriter,
  ) {}

  list(query: ListConcessionsParams) {
    return this.concessions.list(this.db.client, query);
  }

  async get(id: string): Promise<Concession> {
    const concession = await this.concessions.findById(this.db.client, id);
    if (!concession) throw notFound();
    return concession;
  }

  create(input: NewConcession, actor: AuditContext): Promise<Concession> {
    const sanitized = sanitizeNewConcession(input);
    return write(this.db, async (tx) => {
      const concession = await this.concessions.create(tx, sanitized);
      await this.audit.record(tx, {
        ...actor,
        action: 'concession.create',
        targetType: 'concession',
        targetId: concession.id,
        changes: diffChanges<Partial<Concession>>({}, concession, [
          ...CONCESSION_EDITABLE_FIELDS,
          'status',
        ]),
      });
      return concession;
    });
  }

  update(id: string, changes: ConcessionChanges, actor: AuditContext): Promise<Concession> {
    const sanitized = sanitizeChanges(changes);
    return write(this.db, async (tx) => {
      const before = await this.concessions.lockById(tx, id);
      if (!before) throw notFound();

      const after = await this.concessions.update(tx, id, sanitized);

      const fieldDiff = diffChanges(before, after, CONCESSION_EDITABLE_FIELDS);
      if (Object.keys(fieldDiff).length) {
        await this.audit.record(tx, {
          ...actor,
          action: 'concession.update',
          targetType: 'concession',
          targetId: id,
          changes: fieldDiff,
        });
      }

      if (before.status !== after.status) {
        await this.audit.record(tx, {
          ...actor,
          action: 'concession.status_change',
          targetType: 'concession',
          targetId: id,
          changes: { status: [before.status, after.status] },
        });
      }

      return after;
    });
  }

  /**
   * Only concessions unreferenced by cinema offerings (and future historical records) can be deleted.
   * Table-level references are enforced by Postgres ON DELETE RESTRICT and mapped to CONCESSION.IN_USE.
   */
  delete(id: string, actor: AuditContext): Promise<void> {
    return write(this.db, async (tx) => {
      const concession = await this.concessions.lockById(tx, id);
      if (!concession) throw notFound();

      await this.concessions.delete(tx, id);
      await this.audit.record(tx, {
        ...actor,
        action: 'concession.delete',
        targetType: 'concession',
        targetId: id,
        changes: diffChanges<Partial<Concession>>(concession, {}, [
          ...CONCESSION_EDITABLE_FIELDS,
          'status',
        ]),
      });
    });
  }
}

function sanitizeNewConcession(input: NewConcession): NewConcession {
  return {
    code: normalizeConcessionCode(input.code),
    ...(input.type !== undefined ? { type: input.type } : {}),
    name: input.name,
    price: input.price,
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
  };
}

function sanitizeChanges(changes: ConcessionChanges): ConcessionChanges {
  const patch: ConcessionChanges = {};
  for (const field of CONCESSION_EDITABLE_FIELDS) {
    if (changes[field] !== undefined) {
      (patch as Record<string, unknown>)[field] =
        field === 'code' ? normalizeConcessionCode(changes.code!) : changes[field];
    }
  }
  if (changes.status !== undefined) patch.status = changes.status;
  return patch;
}

function notFound() {
  return new ConcessionException('CONCESSION.NOT_FOUND', 'Concession not found');
}
