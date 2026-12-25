import { Injectable } from '@nestjs/common';
import { param } from '@prisma/orm-postgres/runtime';
import type { Page } from '@repo/contracts';
import { toOffset, toOrderBy } from '#/common/requests/index.js';
import { Database, type Db, type Tx } from '#/database/database.service.js';
import type { AuthUsers } from '../auth/ports/auth-users.js';
import type {
  AdminUpdateUserParams,
  ListUsersParams,
  NewUser,
  UpdateProfileParams,
  User,
  UserSortField,
} from './users.model.js';

type UserRow = {
  id: string;
  email: string;
  email_verified_at: Date | null;
  full_name: string;
  phone: string | null;
  date_of_birth: string | null;
  role: string;
  cinema_id: string | null;
  status: string;
  created_at: Date;
  updated_at: Date;
};

const USER_COLUMNS = [
  'id',
  'email',
  'email_verified_at',
  'full_name',
  'phone',
  'date_of_birth',
  'role',
  'cinema_id',
  'status',
  'created_at',
  'updated_at',
] as const satisfies readonly (keyof UserRow)[];

const SORT_COLUMNS = {
  createdAt: 'created_at',
  email: 'email',
  fullName: 'full_name',
} as const satisfies Record<UserSortField, keyof UserRow>;

type UserColumns = Partial<Omit<UserRow, 'id' | 'created_at' | 'updated_at'>>;

/** Queries that work with or without a transaction. */
class UserQueries {
  constructor(protected readonly db: Db) {}

  async findById(id: string): Promise<User | undefined> {
    const [row] = await this.db.query(
      this.db.sql.api.users
        .select(...USER_COLUMNS)
        .where((f, fns) => fns.eq(f.id, id))
        .build(),
    );
    return row && toUser(row);
  }

  /** Email must already be lower case. */
  async findByEmail(email: string): Promise<User | undefined> {
    const [row] = await this.db.query(
      this.db.sql.api.users
        .select(...USER_COLUMNS)
        .where((f, fns) => fns.eq(f.email, email))
        .build(),
    );
    return row && toUser(row);
  }

  /** Writes the profile columns only, so a request body can never reach `role`, `status` or `email`. */
  async updateProfile(id: string, params: UpdateProfileParams): Promise<User | undefined> {
    return this.update(id, profileColumns(params));
  }

  protected async update(id: string, columns: UserColumns): Promise<User | undefined> {
    const [row] = await this.db.query(
      this.db.sql.api.users
        .update({ ...columns, updated_at: new Date() })
        .where((f, fns) => fns.eq(f.id, id))
        .returning(...USER_COLUMNS)
        .build(),
    );
    return row && toUser(row);
  }
}

/** Locks and writes that need a transaction. */
export class UsersTransaction extends UserQueries {
  constructor(private readonly tx: Tx) {
    super(tx);
  }

  /** Acquire before other auth locks. */
  async lockById(id: string): Promise<User | undefined> {
    const [row] = await this.tx.query(
      this.tx.sql.api.users
        .select(...USER_COLUMNS)
        .where((f, fns) => fns.eq(f.id, id))
        .forUpdate()
        .build(),
    );
    return row && toUser(row);
  }

  // Lock the actor up front because inserting the audit log also locks that row.
  async lockForAdminWrite(
    actorId: string,
    targetId: string,
    includeActiveAdmins = false,
  ): Promise<User[]> {
    const rows = await this.tx.query(
      this.tx.sql.api.users
        .select(...USER_COLUMNS)
        .where((f, fns) => {
          const ids = fns.in(f.id, [actorId, targetId]);
          if (!includeActiveAdmins) return ids;
          return fns.or(ids, fns.and(fns.eq(f.role, 'admin'), fns.eq(f.status, 'active')));
        })
        .orderBy('id', { direction: 'asc' })
        .forUpdate()
        .build(),
    );
    return rows.map(toUser);
  }

  /** A changed email is marked verified at `at`; the same email keeps its verification. */
  async updateByAdmin(
    id: string,
    { email, ...profile }: AdminUpdateUserParams,
    at: Date,
  ): Promise<User | undefined> {
    const columns: UserColumns = profileColumns(profile);
    if (email !== undefined) {
      const current = await this.findById(id);
      columns.email = email;
      if (current?.email !== email) columns.email_verified_at = at;
    }
    return this.update(id, columns);
  }

  async updateRole(
    id: string,
    role: User['role'],
    cinemaId: string | null,
  ): Promise<User | undefined> {
    return this.update(id, { role, cinema_id: cinemaId });
  }

  async updateStatus(id: string, status: User['status']): Promise<User | undefined> {
    return this.update(id, { status });
  }

  async createIfEmailFree(user: NewUser): Promise<User | undefined> {
    // The query builder has no ON CONFLICT.
    const [created] = await this.tx.query(
      this.tx.raw.sql`
        INSERT INTO api.users (email, full_name, role, cinema_id, email_verified_at)
        VALUES (${user.email}, ${user.fullName}, ${user.role}, ${param(user.cinemaId ?? null, { codecId: 'pg/uuid@1' })},
          ${param(user.emailVerifiedAt, { codecId: 'pg/timestamptz-date@1' })})
        ON CONFLICT (email) DO NOTHING
        RETURNING id`
        .returnsRow({ id: 'pg/uuid@1' })
        .build(),
    );
    return created && this.findById(created.id);
  }

  /** Keeps an earlier verification time. */
  async markEmailVerified(id: string, at: Date): Promise<void> {
    await this.tx.execute(
      this.tx.sql.api.users
        .update({ email_verified_at: at, updated_at: at })
        .where((f, fns) => fns.and(fns.eq(f.id, id), fns.eq(f.email_verified_at, null)))
        .build(),
    );
  }

  /** Email must already be lower case. Writes `email` only and preserves `email_verified_at`. */
  async updateEmail(id: string, email: string): Promise<User | undefined> {
    return this.update(id, { email });
  }
}

@Injectable()
export class UsersRepository extends UserQueries implements AuthUsers {
  constructor(database: Database) {
    super(database.client);
  }

  with(tx: Tx): UsersTransaction {
    return new UsersTransaction(tx);
  }

  async list(query: ListUsersParams): Promise<Page<User>> {
    const { limit, offset } = toOffset(query);
    const { q, role, status, emailVerified } = query;
    const { users } = this.db.sql.api;

    let rows = users.select(...USER_COLUMNS);
    let count = users.select('total', (_f, fns) => fns.count());
    if (q) {
      const pattern = `%${escapeLike(q)}%`;
      rows = rows.where((f, fns) =>
        fns.or(fns.ilike(f.email, pattern), fns.ilike(f.full_name, pattern)),
      );
      count = count.where((f, fns) =>
        fns.or(fns.ilike(f.email, pattern), fns.ilike(f.full_name, pattern)),
      );
    }
    if (role) {
      rows = rows.where((f, fns) => fns.eq(f.role, role));
      count = count.where((f, fns) => fns.eq(f.role, role));
    }
    if (status) {
      rows = rows.where((f, fns) => fns.eq(f.status, status));
      count = count.where((f, fns) => fns.eq(f.status, status));
    }
    if (emailVerified !== undefined) {
      rows = rows.where((f, fns) =>
        emailVerified ? fns.ne(f.email_verified_at, null) : fns.eq(f.email_verified_at, null),
      );
      count = count.where((f, fns) =>
        emailVerified ? fns.ne(f.email_verified_at, null) : fns.eq(f.email_verified_at, null),
      );
    }
    for (const { column, order } of toOrderBy(query.sort, SORT_COLUMNS)) {
      rows = rows.orderBy(column, { direction: order });
    }

    const [items, [total]] = await Promise.all([
      this.db.query(
        // `id` last keeps paging stable.
        rows.orderBy('id', { direction: 'asc' }).limit(limit).offset(offset).build(),
      ),
      this.db.query(count.build()),
    ]);
    return {
      items: items.map(toUser),
      page: query.page,
      limit: query.limit,
      total: total?.total ?? 0,
    };
  }
}

function profileColumns(params: UpdateProfileParams): UserColumns {
  const columns: UserColumns = {};
  if (params.fullName !== undefined) columns.full_name = params.fullName;
  if (params.phone !== undefined) columns.phone = params.phone;
  if (params.dateOfBirth !== undefined) columns.date_of_birth = params.dateOfBirth;
  return columns;
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    emailVerifiedAt: row.email_verified_at,
    fullName: row.full_name,
    phone: row.phone,
    dateOfBirth: row.date_of_birth,
    role: row.role as User['role'],
    cinemaId: row.cinema_id,
    status: row.status as User['status'],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** `%` and `_` in a search term match literally. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
