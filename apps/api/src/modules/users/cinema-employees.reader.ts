import { Injectable } from '@nestjs/common';
import type { Tx } from '#/database/database.service.js';
import type { CinemaEmployees } from '../cinemas/ports/cinema-employees.js';

@Injectable()
export class CinemaEmployeesReader implements CinemaEmployees {
  async assignedCinemaIds(tx: Tx, ids: readonly string[]): Promise<Set<string>> {
    if (!ids.length) return new Set();
    const rows = await tx.query(
      tx.sql.api.users
        .select('cinema_id')
        .where((f, fns) => fns.in(f.cinema_id, [...ids]))
        .distinct()
        .build(),
    );
    return new Set(rows.flatMap((row) => row.cinema_id ?? []));
  }
}
