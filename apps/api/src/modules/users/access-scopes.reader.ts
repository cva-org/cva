import { Injectable } from '@nestjs/common';
import type { Role } from '@repo/contracts';
import { Database } from '#/database/database.service.js';
import type { AccessScopes, UserScope } from '../auth/ports/access-scopes.js';

@Injectable()
export class AccessScopesReader implements AccessScopes {
  constructor(private readonly db: Database) {}

  async byIds(ids: readonly string[]): Promise<Map<string, UserScope>> {
    if (!ids.length) return new Map();
    const { client } = this.db;
    const rows = await client.query(
      client.sql.api.users
        .select('id', 'role', 'cinema_id')
        .where((f, fns) => fns.and(fns.in(f.id, [...ids]), fns.eq(f.status, 'active')))
        .build(),
    );
    return new Map(
      rows.map((row) => [row.id, { role: row.role as Role, cinemaId: row.cinema_id }]),
    );
  }
}
