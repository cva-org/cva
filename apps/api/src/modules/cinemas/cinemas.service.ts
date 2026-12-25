import { Injectable } from '@nestjs/common';
import { constraintTransaction, type ConstraintErrors } from '@repo/backend/database';
import type { AuthContext } from '#/common/auth/auth-context.js';
import { inCinemaScope, scopeToCinema } from '#/common/auth/cinema-scope.js';
import { Database } from '#/database/database.service.js';
import type { AuditContext } from '#/modules/audit-logs/audit-logs.model.js';
import { diffChanges } from '#/modules/audit-logs/diff-changes.js';
import { AuditWriter } from '#/modules/audit-logs/ports/audit-writer.js';
import { CinemaException, type CinemaErrorCode } from './cinemas.errors.js';
import {
  CINEMA_EDITABLE_FIELDS,
  type Cinema,
  type CinemaChanges,
  type ListCinemasParams,
  type NewCinema,
} from './cinemas.model.js';
import { assertCinemaTransition, requiresShowtimeCheck } from './cinemas.policy.js';
import { CinemasRepository } from './cinemas.repository.js';
import { CinemaEmployees } from './ports/cinema-employees.js';
import { CinemaShowtimeUsage } from './ports/cinema-showtime-usage.js';

/** Constraint names from the catalog and cinema-scope migrations. */
const CONSTRAINT_ERRORS = {
  '23505': {
    cinemas_slug_key: ['CINEMA.SLUG_TAKEN', 'Slug is already in use', 'slug'],
  },
  '23503': {
    rooms_cinema_id_fkey: ['CINEMA.IN_USE', 'Delete the rooms in this cinema first'],
    users_cinema_id_fkey: ['CINEMA.IN_USE', 'Reassign employees from this cinema first'],
    showtimes_cinema_id_fkey: ['CINEMA.IN_USE', 'Screenings reference this cinema'],
    cinema_concessions_cinema_id_fkey: [
      'CINEMA.IN_USE',
      'Remove cinema concession overrides first',
    ],
    price_lists_cinema_id_fkey: ['CINEMA.IN_USE', 'Remove cinema price lists first'],
    audit_logs_cinema_id_fkey: ['CINEMA.IN_USE', 'Audit history references this cinema'],
  },
} as const satisfies ConstraintErrors<CinemaErrorCode>;

const write = constraintTransaction(CONSTRAINT_ERRORS, CinemaException);

@Injectable()
export class CinemasService {
  constructor(
    private readonly db: Database,
    private readonly cinemas: CinemasRepository,
    private readonly showtimeUsage: CinemaShowtimeUsage,
    private readonly employees: CinemaEmployees,
    private readonly audit: AuditWriter,
  ) {}

  list(query: Omit<ListCinemasParams, 'cinemaId'>, auth: AuthContext) {
    return this.cinemas.list({ ...query, cinemaId: scopeToCinema(auth) });
  }

  async get(id: string, auth: AuthContext): Promise<Cinema> {
    if (!inCinemaScope(auth, id)) throw notFound();
    const cinema = await this.cinemas.findById(id);
    if (!cinema) throw notFound();
    return cinema;
  }

  create(input: NewCinema, actor: AuditContext): Promise<Cinema> {
    return write(this.db, async (tx) => {
      const cinema = await this.cinemas.with(tx).create(input);
      await this.audit.record(tx, {
        ...actor,
        action: 'cinema.create',
        targetType: 'cinema',
        targetId: cinema.id,
        changes: diffChanges<Partial<Cinema>>({}, cinema, [...CINEMA_EDITABLE_FIELDS, 'status']),
      });
      return cinema;
    });
  }

  update(id: string, changes: CinemaChanges, actor: AuditContext): Promise<Cinema> {
    return write(this.db, async (tx) => {
      const cinemas = this.cinemas.with(tx);
      const before = await cinemas.lockById(id);
      if (!before) throw notFound();

      if (before.status === 'closed') {
        throw new CinemaException('CINEMA.CLOSED', 'Closed cinemas cannot be modified');
      }

      if (changes.status !== undefined && changes.status !== before.status) {
        assertCinemaTransition(before.status, changes.status);
        if (requiresShowtimeCheck(before.status, changes.status)) {
          const usage = (await this.showtimeUsage.byCinemaIds(tx, [id])).get(id);
          if (usage?.hasRunning || usage?.hasUpcoming) {
            throw new CinemaException(
              'CINEMA.SCHEDULED',
              'Cancel or finish running and upcoming screenings before deactivating or closing this cinema',
              'status',
            );
          }
        }
        if (
          changes.status === 'closed' &&
          (await this.employees.assignedCinemaIds(tx, [id])).has(id)
        ) {
          throw new CinemaException(
            'CINEMA.IN_USE',
            'Reassign employees from this cinema before closing it',
            'status',
          );
        }
      }

      const after = await cinemas.update(id, changes);

      const fieldDiff = diffChanges(before, after, CINEMA_EDITABLE_FIELDS);
      if (Object.keys(fieldDiff).length) {
        await this.audit.record(tx, {
          ...actor,
          action: 'cinema.update',
          targetType: 'cinema',
          targetId: id,
          changes: fieldDiff,
        });
      }

      if (before.status !== after.status) {
        await this.audit.record(tx, {
          ...actor,
          action: 'cinema.status_change',
          targetType: 'cinema',
          targetId: id,
          changes: { status: [before.status, after.status] },
        });
      }

      return after;
    });
  }

  /**
   * Only a draft cinema with no rooms, assigned employees, screenings or other references.
   * Table-level references are enforced by Postgres ON DELETE RESTRICT and mapped to CINEMA.IN_USE.
   */
  delete(id: string, actor: AuditContext): Promise<void> {
    return write(this.db, async (tx) => {
      const cinemas = this.cinemas.with(tx);
      const cinema = await cinemas.lockById(id);
      if (!cinema) throw notFound();
      if (cinema.status !== 'draft') {
        throw new CinemaException('CINEMA.NOT_DRAFT', 'Only draft cinemas can be deleted');
      }
      if ((await this.showtimeUsage.byCinemaIds(tx, [id])).has(id)) {
        throw new CinemaException('CINEMA.IN_USE', 'Screenings reference this cinema');
      }

      await cinemas.delete(id);
      await this.audit.record(tx, {
        ...actor,
        action: 'cinema.delete',
        targetType: 'cinema',
        targetId: id,
        changes: diffChanges<Partial<Cinema>>(cinema, {}, ['name', 'slug', 'province']),
      });
    });
  }
}

function notFound() {
  return new CinemaException('CINEMA.NOT_FOUND', 'Cinema not found');
}
