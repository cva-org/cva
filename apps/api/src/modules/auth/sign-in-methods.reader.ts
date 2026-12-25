import { Injectable } from '@nestjs/common';
import { Database } from '#/database/database.service.js';
import type { SignInMethods } from '../users/ports/sign-in-methods.js';
import type { AuthProvider } from './auth.model.js';

/** Implements the users module's `SignInMethods` port over `auth_identities`. */
@Injectable()
export class SignInMethodsReader implements SignInMethods {
  constructor(private readonly db: Database) {}

  async providersOf(userIds: string[]): Promise<Map<string, AuthProvider[]>> {
    const providers = new Map<string, AuthProvider[]>();
    if (userIds.length === 0) return providers;

    const { client } = this.db;
    const rows = await client.query(
      client.sql.api.auth_identities
        .select('user_id', 'provider')
        .where((f, fns) => fns.in(f.user_id, userIds))
        .orderBy('user_id', { direction: 'asc' })
        .orderBy('provider', { direction: 'asc' })
        .build(),
    );

    for (const row of rows) {
      const list = providers.get(row.user_id) ?? [];
      list.push(row.provider as AuthProvider);
      providers.set(row.user_id, list);
    }
    return providers;
  }
}
