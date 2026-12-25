import { Injectable } from '@nestjs/common';
import { Database } from '#/database/database.service.js';
import type { AuditActor, AuditActors } from '../audit-logs/ports/audit-actors.js';

@Injectable()
export class AuditActorsReader implements AuditActors {
  constructor(private readonly db: Database) {}

  async byIds(userIds: string[]): Promise<Map<string, AuditActor>> {
    if (userIds.length === 0) return new Map();
    const { client } = this.db;
    const rows = await client.query(
      client.sql.api.users
        .select('id', 'email', 'full_name')
        .where((f, fns) => fns.in(f.id, userIds))
        .build(),
    );
    return new Map(
      rows.map((row) => [row.id, { id: row.id, email: row.email, fullName: row.full_name }]),
    );
  }
}
