import { Injectable } from '@nestjs/common';
import {
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@repo/backend';
import { isUniqueViolation } from '@repo/backend/database';
import type { Role } from '@repo/contracts';
import { randomUUID } from 'node:crypto';
import { Database } from '#/database/database.service.js';
import { OtpInvalidException } from '../auth/auth.errors.js';
import { EmailChangeMailer } from './ports/email-change-mailer.js';
import { EmailChangeOtp } from './ports/email-change-otp.js';
import { UserEmailTakenException, UserEmailUnchangedException } from './users.errors.js';
import type { User } from './users.model.js';
import { UsersRepository } from './users.repository.js';

export type RequestEmailChangeInput = {
  userId: string;
  role: Role;
  /** Lower case. */
  newEmail: string;
  requestId?: string;
};

export type ConfirmEmailChangeInput = {
  userId: string;
  role: Role;
  code: string;
};

@Injectable()
export class EmailChangeService {
  constructor(
    private readonly db: Database,
    private readonly users: UsersRepository,
    private readonly otp: EmailChangeOtp,
    private readonly mailer: EmailChangeMailer,
  ) {}

  async requestChange({
    userId,
    role,
    newEmail,
    requestId,
  }: RequestEmailChangeInput): Promise<void> {
    assertCustomer(role);

    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException();
    assertCustomer(user.role);

    if (newEmail === user.email) throw new UserEmailUnchangedException();

    // Do not check whether `newEmail` belongs to another account here, to avoid leaking accounts.
    const code = await this.otp.issueCode({
      subject: user.id,
      purpose: 'email_change',
      target: newEmail,
    });

    const accepted = await this.mailer.send({
      template: 'email-change',
      to: newEmail,
      data: { fullName: user.fullName, code, expiresInMinutes: this.otp.ttlMinutes },
      idempotencyKey: `email-change:${user.id}:${randomUUID()}`,
      requestId,
    });
    if (!accepted) throw new ServiceUnavailableException();
  }

  async confirmChange({ userId, role, code }: ConfirmEmailChangeInput): Promise<User> {
    assertCustomer(role);

    // Verify OTP outside the Postgres transaction.
    const newEmail = await this.otp.verifyCode({
      subject: userId,
      purpose: 'email_change',
      code,
    });
    if (!newEmail) throw new OtpInvalidException();

    const updated = await this.db.transaction(async (tx) => {
      const users = this.users.with(tx);
      const user = await users.lockById(userId);
      if (!user) throw new UnauthorizedException();
      assertCustomer(user.role);

      if (user.email === newEmail) return user;

      const existing = await users.findByEmail(newEmail);
      if (existing && existing.id !== user.id) throw new UserEmailTakenException();

      try {
        const saved = await users.updateEmail(user.id, newEmail);
        if (!saved) throw new UnauthorizedException();
        return saved;
      } catch (err) {
        if (isUniqueViolation(err)) throw new UserEmailTakenException({ cause: err });
        throw err;
      }
    });

    return updated;
  }
}

function assertCustomer(role: Role): void {
  if (role !== 'customer') {
    throw new ForbiddenException({ message: 'Only customers can change their own email' });
  }
}
