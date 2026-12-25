import { Injectable } from '@nestjs/common';
import { ForbiddenException } from '@repo/backend';
import { isUniqueViolation } from '@repo/backend/database';
import { isCinemaRole, type Role } from '@repo/contracts';
import { Database, type Tx } from '#/database/database.service.js';
import type { AuditAction, AuditContext, NewAuditLog } from '../audit-logs/audit-logs.model.js';
import { diffChanges } from '../audit-logs/diff-changes.js';
import { AuditWriter } from '../audit-logs/ports/audit-writer.js';
import { AssignmentCinemas } from './ports/assignment-cinemas.js';
import { PasswordCredentials } from './ports/password-credentials.js';
import { SignInMethods } from './ports/sign-in-methods.js';
import { UserSessions } from './ports/user-sessions.js';
import {
  AssignmentCinemaNotFoundException,
  CannotBanSelfException,
  CannotChangeOwnRoleException,
  InvalidCinemaException,
  LastAdminException,
  UserAlreadyActiveException,
  UserAlreadyBannedException,
  UserEmailTakenException,
  UserNotFoundException,
} from './users.errors.js';
import {
  EMPLOYEE_ROLES,
  type AdminUpdateUserParams,
  type EmployeeRole,
  type User,
} from './users.model.js';
import { UsersRepository } from './users.repository.js';
import { withProviders, type AdminUser } from './users.service.js';

export type CreateEmployeeInput = {
  /** Lower case. */
  email: string;
  fullName: string;
  role: EmployeeRole;
  cinemaId?: string;
  password: string;
};

const DETAIL_FIELDS = ['fullName', 'email', 'phone', 'dateOfBirth'] as const;

/**
 * What admins change on other accounts. Each action writes its audit log in the same transaction.
 * Lock order: users by id → identity → sessions.
 */
@Injectable()
export class UserAdminService {
  constructor(
    private readonly db: Database,
    private readonly users: UsersRepository,
    private readonly signInMethods: SignInMethods,
    private readonly sessions: UserSessions,
    private readonly passwords: PasswordCredentials,
    private readonly auditLogs: AuditWriter,
    private readonly cinemas: AssignmentCinemas,
  ) {}

  /** Counts the email as verified: a shared mailbox such as `letan@cinova.vn` may not exist. */
  async createEmployee(
    { email, fullName, role, cinemaId, password }: CreateEmployeeInput,
    audit: AuditContext,
  ): Promise<AdminUser> {
    const secretHash = await this.passwords.hashPassword(password);

    const created = await this.db.transaction(async (tx) => {
      await this.validateAssignment(tx, role, cinemaId ?? null);
      const user = await this.users
        .with(tx)
        .createIfEmailFree({ email, fullName, role, cinemaId, emailVerifiedAt: new Date() });
      if (!user) throw new UserEmailTakenException();
      await this.passwords.setPasswordHash(tx, user.id, secretHash);
      const changes: NonNullable<NewAuditLog['changes']> = {
        email: [null, user.email],
        fullName: [null, user.fullName],
        role: [null, user.role],
      };
      if (user.cinemaId) changes.cinemaId = [null, user.cinemaId];
      await this.record(tx, 'user.create', user.id, audit, { changes, cinemaId: user.cinemaId });
      return user;
    });
    return withProviders(created, this.signInMethods);
  }

  async resetPassword(userId: string, newPassword: string, audit: AuditContext): Promise<void> {
    const secretHash = await this.passwords.hashPassword(newPassword);

    await this.db.transaction(async (tx) => {
      const users = this.users.with(tx);
      const lockedUsers = await users.lockForAdminWrite(audit.actorId, userId);
      const user = lockedUsers.find(({ id }) => id === userId);
      if (!user) throw new UserNotFoundException();
      if (!EMPLOYEE_ROLES.some((role) => role === user.role)) {
        throw new ForbiddenException({
          message: 'Only employee passwords can be reset by an admin',
        });
      }

      await this.passwords.setPasswordHash(tx, userId, secretHash);
      await this.sessions.revokeSessions(tx, userId, 'password_reset');
      await this.record(tx, 'user.password_reset', userId, audit);
    });
  }

  async update(
    userId: string,
    params: AdminUpdateUserParams,
    audit: AuditContext,
  ): Promise<AdminUser> {
    const updated = await this.db.transaction(async (tx) => {
      const users = this.users.with(tx);
      const lockedUsers = await users.lockForAdminWrite(audit.actorId, userId);
      const user = lockedUsers.find(({ id }) => id === userId);
      if (!user) throw new UserNotFoundException();

      if (params.email !== undefined && params.email !== user.email) {
        if (await users.findByEmail(params.email)) throw new UserEmailTakenException();
      }
      const saved = await users.updateByAdmin(userId, params, new Date()).catch((err: unknown) => {
        // Someone took the email after the check.
        if (isUniqueViolation(err)) throw new UserEmailTakenException({ cause: err });
        throw err;
      });
      if (!saved) throw new UserNotFoundException();

      const changes = diffChanges(user, saved, DETAIL_FIELDS);
      if (Object.keys(changes).length > 0) {
        await this.record(tx, 'user.update', userId, audit, { changes });
      }
      return saved;
    });
    return withProviders(updated, this.signInMethods);
  }

  async changeRole(userId: string, role: Role, audit: AuditContext, cinemaId?: string) {
    if (userId === audit.actorId) throw new CannotChangeOwnRoleException();
    return this.changeAssignment(userId, audit, role, cinemaId);
  }

  changeCinema(userId: string, cinemaId: string, audit: AuditContext) {
    return this.changeAssignment(userId, audit, undefined, cinemaId);
  }

  private async changeAssignment(
    userId: string,
    audit: AuditContext,
    requestedRole: Role | undefined,
    cinemaId: string | undefined,
  ): Promise<AdminUser> {
    const updated = await this.db.transaction(async (tx) => {
      const users = this.users.with(tx);
      const lockedUsers = await users.lockForAdminWrite(
        audit.actorId,
        userId,
        requestedRole !== undefined,
      );
      const user = lockedUsers.find(({ id }) => id === userId);
      if (!user) throw new UserNotFoundException();
      const role = requestedRole ?? user.role;
      const changedRole = user.role !== role;
      if (changedRole && isLastActiveAdmin(user, lockedUsers)) throw new LastAdminException();

      const nextCinema = cinemaId ?? (isCinemaRole(role) ? user.cinemaId : null);
      if (!changedRole && nextCinema === user.cinemaId) return user;
      await this.validateAssignment(tx, role, nextCinema);
      const saved = await users.updateRole(userId, role, nextCinema);
      if (!saved) throw new UserNotFoundException();
      await this.sessions.revokeSessions(
        tx,
        userId,
        changedRole ? 'role_changed' : 'cinema_changed',
      );
      const changes = diffChanges(user, saved, ['role', 'cinemaId']);
      await this.record(
        tx,
        changedRole ? 'user.role_change' : 'user.cinema_change',
        userId,
        audit,
        {
          changes,
          cinemaId: saved.cinemaId ?? user.cinemaId,
        },
      );
      return saved;
    });
    return withProviders(updated, this.signInMethods);
  }

  private async validateAssignment(tx: Tx, role: Role, cinemaId: string | null) {
    if (isCinemaRole(role) !== (cinemaId !== null)) throw new InvalidCinemaException();
    if (cinemaId && !(await this.cinemas.lockAssignable(tx, [cinemaId])).has(cinemaId)) {
      throw new AssignmentCinemaNotFoundException();
    }
  }

  /** Login and Google sign-in answer 403 AUTH.ACCOUNT_BANNED from now on. */
  async ban(userId: string, reason: string | undefined, audit: AuditContext): Promise<AdminUser> {
    if (userId === audit.actorId) throw new CannotBanSelfException();

    const updated = await this.db.transaction(async (tx) => {
      const users = this.users.with(tx);
      const lockedUsers = await users.lockForAdminWrite(audit.actorId, userId, true);
      const user = lockedUsers.find(({ id }) => id === userId);
      if (!user) throw new UserNotFoundException();
      if (user.status === 'banned') throw new UserAlreadyBannedException();
      if (isLastActiveAdmin(user, lockedUsers)) throw new LastAdminException();

      const saved = await users.updateStatus(userId, 'banned');
      if (!saved) throw new UserNotFoundException();
      await this.sessions.revokeSessions(tx, userId, 'account_banned');
      const changes = diffChanges(user, saved, ['status']);
      await this.record(tx, 'user.ban', userId, audit, { changes, reason });
      return saved;
    });
    return withProviders(updated, this.signInMethods);
  }

  /** The user signs in again themselves: revoked sessions stay revoked. */
  async unban(userId: string, audit: AuditContext): Promise<AdminUser> {
    const updated = await this.db.transaction(async (tx) => {
      const users = this.users.with(tx);
      const lockedUsers = await users.lockForAdminWrite(audit.actorId, userId);
      const user = lockedUsers.find(({ id }) => id === userId);
      if (!user) throw new UserNotFoundException();
      if (user.status === 'active') throw new UserAlreadyActiveException();

      const saved = await users.updateStatus(userId, 'active');
      if (!saved) throw new UserNotFoundException();
      const changes = diffChanges(user, saved, ['status']);
      await this.record(tx, 'user.unban', userId, audit, { changes });
      return saved;
    });
    return withProviders(updated, this.signInMethods);
  }

  private record(
    tx: Tx,
    action: AuditAction,
    userId: string,
    audit: AuditContext,
    details: Pick<NewAuditLog, 'changes' | 'reason' | 'cinemaId'> = {},
  ): Promise<void> {
    return this.auditLogs.record(tx, {
      ...audit,
      action,
      targetType: 'user',
      targetId: userId,
      ...details,
    });
  }
}

function isLastActiveAdmin(user: User, lockedUsers: readonly User[]): boolean {
  return (
    user.role === 'admin' &&
    user.status === 'active' &&
    !lockedUsers.some(
      ({ id, role, status }) => id !== user.id && role === 'admin' && status === 'active',
    )
  );
}
