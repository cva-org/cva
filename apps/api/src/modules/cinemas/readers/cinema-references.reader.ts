import { Inject, Injectable } from '@nestjs/common';
import { LOCK_MODES, type LockMode } from '#/common/lock-mode.js';
import { Database, type Tx } from '#/database/database.service.js';
import type { ConcessionCinemas } from '#/modules/concessions/ports/concession-cinemas.js';
import type { AssignmentCinemas } from '#/modules/users/ports/assignment-cinemas.js';
import type { Cinema } from '../cinemas.model.js';
import { CinemasRepository } from '../cinemas.repository.js';
import type { DbSource } from '../cinemas.sql.js';

/** Cinema rows that employees and concession offerings point to. */
@Injectable()
export class CinemaReferencesReader implements AssignmentCinemas, ConcessionCinemas {
  private readonly cinemas: CinemasRepository;

  constructor(@Inject(Database) source: DbSource) {
    this.cinemas = new CinemasRepository(source);
  }

  findById(id: string): Promise<Cinema | undefined> {
    return this.cinemas.findById(id);
  }

  lockById(tx: Tx, id: string, mode: LockMode = LOCK_MODES.UPDATE): Promise<Cinema | undefined> {
    return this.cinemas.with(tx).lockById(id, mode);
  }

  /** Open cinemas among `ids`, locked FOR SHARE so they cannot close before the commit. */
  async lockAssignable(tx: Tx, ids: readonly string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await tx.query(
      tx.sql.api.cinemas
        .select('id')
        .where((f, fns) => fns.and(fns.in(f.id, [...ids]), fns.ne(f.status, 'closed')))
        .orderBy('id', { direction: 'asc' })
        .forShare()
        .build(),
    );
    return new Set(rows.map((row) => row.id));
  }
}
