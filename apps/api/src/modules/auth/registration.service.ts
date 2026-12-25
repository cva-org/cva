import { Injectable } from '@nestjs/common';
import { ConflictException, ServiceUnavailableException, type SendEmailDto } from '@repo/backend';
import { Database } from '#/database/database.service.js';
import { createHash, randomUUID } from 'node:crypto';
import { AuthUsers } from './ports/auth-users.js';
import { UserEmailTakenException } from '#/modules/users/users.errors.js';
import { AccountBannedException, OtpInvalidException } from './auth.errors.js';
import type { ClientInfo } from './auth.model.js';
import { AuthRepository } from './auth.repository.js';
import { AuthService, type SignInResult } from './auth.service.js';
import { OtpService } from './otp.service.js';
import { AuthMailer } from './ports/auth-mailer.js';
import { hashPassword } from './password.js';

export type RegisterInput = {
  /** Lower case. */
  email: string;
  password: string;
  fullName: string;
  requestId?: string;
};

export type RegisterResult = {
  email: string;
};

export type VerifyEmailInput = {
  /** Lower case. */
  email: string;
  code: string;
  client: ClientInfo;
};

export type ResendVerificationInput = {
  /** Lower case. */
  email: string;
  requestId?: string;
};

function passwordVersion(secretHash: string): string {
  return createHash('sha256').update(secretHash).digest('hex');
}

// Lock order: user → identity → session, as in AuthService.
@Injectable()
export class RegistrationService {
  constructor(
    private readonly db: Database,
    private readonly users: AuthUsers,
    private readonly repository: AuthRepository,
    private readonly auth: AuthService,
    private readonly otp: OtpService,
    private readonly mailer: AuthMailer,
  ) {}

  async register({ email, password, fullName, requestId }: RegisterInput): Promise<RegisterResult> {
    const existing = await this.users.findByEmail(email);
    if (existing && (existing.emailVerifiedAt !== null || existing.role !== 'customer')) {
      throw new UserEmailTakenException();
    }

    const secretHash = await hashPassword(password);

    const { account, reservedCode } = await this.db.transaction(async (tx) => {
      const users = this.users.with(tx);
      const repo = this.repository.with(tx);

      const created = await users.createIfEmailFree({
        email,
        fullName,
        role: 'customer',
        emailVerifiedAt: null,
      });
      if (created) {
        await repo.createPasswordIdentity(created.id, secretHash);
        return { account: created, reservedCode: undefined };
      }

      const found = await users.findByEmail(email);
      const lockedUser = found && (await users.lockById(found.id));
      if (!lockedUser) throw new ConflictException();
      if (lockedUser.emailVerifiedAt !== null || lockedUser.role !== 'customer') {
        throw new UserEmailTakenException();
      }

      // Reserve the OTP under the user lock so a cooldown rejection leaves the account intact.
      const code = await this.issueVerificationCode(lockedUser.id, secretHash);
      await users.updateProfile(lockedUser.id, { fullName });
      const lockedIdentity = await repo.lockPasswordIdentity(lockedUser.id);
      if (lockedIdentity) {
        await repo.updatePasswordHash(lockedIdentity.id, secretHash, new Date());
      } else {
        await repo.createPasswordIdentity(lockedUser.id, secretHash);
      }

      return { account: { ...lockedUser, fullName }, reservedCode: code };
    });

    const code = reservedCode ?? (await this.issueVerificationCode(account.id, secretHash));
    const accepted = await this.sendVerificationEmail(account, code, requestId);
    if (!accepted) throw new ServiceUnavailableException();

    return { email: account.email };
  }

  /**
   * Verifies the OTP before opening a Postgres transaction, then marks the email verified
   * and opens a non-remembered session in the same transaction.
   */
  async verifyEmail({ email, code, client }: VerifyEmailInput): Promise<SignInResult> {
    const user = await this.users.findByEmail(email);
    if (!user || user.emailVerifiedAt !== null) throw new OtpInvalidException();

    const otpVersion = await this.otp.verifyCode({
      subject: user.id,
      purpose: 'email_verification',
      code,
    });

    return this.db.transaction(async (tx) => {
      const users = this.users.with(tx);
      const lockedUser = await users.lockById(user.id);
      if (!lockedUser || lockedUser.email !== email || lockedUser.emailVerifiedAt !== null) {
        throw new OtpInvalidException();
      }
      if (lockedUser.status === 'banned') throw new AccountBannedException();

      const identity = await this.repository.with(tx).lockPasswordIdentity(lockedUser.id);
      if (!identity?.secretHash || otpVersion !== passwordVersion(identity.secretHash)) {
        throw new OtpInvalidException();
      }

      await users.markEmailVerified(lockedUser.id, new Date());
      return this.auth.createSession(tx, lockedUser.id, { remember: false, client });
    });
  }

  /** Silently returns for unknown, already-verified, or banned accounts to avoid leaking state. */
  async resendVerification({ email, requestId }: ResendVerificationInput): Promise<void> {
    const user = await this.users.findByEmail(email);
    if (!user || user.emailVerifiedAt !== null || user.status === 'banned') return;

    const verification = await this.db.transaction(async (tx) => {
      const account = await this.users.with(tx).lockById(user.id);
      if (
        !account ||
        account.email !== email ||
        account.emailVerifiedAt !== null ||
        account.status === 'banned'
      ) {
        return;
      }
      const identity = await this.repository.with(tx).lockPasswordIdentity(account.id);
      if (!identity?.secretHash) return;
      const code = await this.issueVerificationCode(account.id, identity.secretHash);
      return { account, code };
    });

    if (verification) {
      await this.sendVerificationEmail(verification.account, verification.code, requestId);
    }
  }

  private issueVerificationCode(userId: string, secretHash: string): Promise<string> {
    return this.otp.issueCode({
      subject: userId,
      purpose: 'email_verification',
      target: passwordVersion(secretHash),
    });
  }

  private sendVerificationEmail(
    account: { id: string; email: string; fullName: string },
    code: string,
    requestId?: string,
  ): Promise<SendEmailDto | undefined> {
    return this.mailer.send({
      template: 'email-verification',
      to: account.email,
      data: { fullName: account.fullName, code, expiresInMinutes: this.otp.ttlMinutes },
      idempotencyKey: `email-verification:${account.id}:${randomUUID()}`,
      requestId,
    });
  }
}
