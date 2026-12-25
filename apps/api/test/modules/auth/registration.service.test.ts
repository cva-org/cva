import {
  AccountBannedException,
  AUTH_ERROR_CODE,
  OtpAttemptsExceededException,
  OtpInvalidException,
  OtpResendTooSoonException,
} from '#/modules/auth/auth.errors.js';
import type { AuthIdentity, ClientInfo } from '#/modules/auth/auth.model.js';
import type { AuthRepository } from '#/modules/auth/auth.repository.js';
import type { AuthService, SignInResult } from '#/modules/auth/auth.service.js';
import { OTP_CODE_PATTERN, OTP_TTL_MINUTES, OtpService } from '#/modules/auth/otp.service.js';
import { verifyPassword } from '#/modules/auth/password.js';
import { RegistrationService } from '#/modules/auth/registration.service.js';
import type { AuthEmailInput } from '#/modules/auth/ports/auth-mailer.js';
import { type User } from '#/modules/users/users.model.js';
import type { NewUser, UpdateProfileParams } from '#/modules/users/users.model.js';
import type { AuthUsers, AuthUserTransaction } from '#/modules/auth/ports/auth-users.js';
import { UserEmailTakenException } from '#/modules/users/users.errors.js';
import type { Database, Tx } from '#/database/database.service.js';
import { makeSession } from './support/sessions.js';
import { makeUser } from './support/users.js';
import { createFakeOtpStore } from './support/otp.store.js';
import { transactionRepo } from './support/transaction.js';
import { TEST_OTP_SECRET } from './support/constants.js';
import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const NOW = new Date('2026-12-10T09:00:00.000Z');
const fakeTrx = { __fakeTrx: true } as unknown as Tx;
const fakeDb = {
  transaction: <T>(fn: (trx: Tx) => Promise<T>) => fn(fakeTrx),
} as unknown as Database;

function createInMemoryRepos(initialUsers: readonly User[] = []) {
  const users = initialUsers.map((u) => ({ ...u }));
  const identities: AuthIdentity[] = [];

  const usersRepo: Pick<
    AuthUserTransaction,
    'findByEmail' | 'lockById' | 'createIfEmailFree' | 'updateProfile' | 'markEmailVerified'
  > & {
    getById(id: string): User | undefined;
  } = {
    async findByEmail(email) {
      const found = users.find((u) => u.email === email);
      return found && { ...found };
    },
    async lockById(id) {
      const found = users.find((u) => u.id === id);
      return found && { ...found };
    },
    async createIfEmailFree(input: NewUser) {
      if (users.some((u) => u.email === input.email)) return undefined;
      const now = new Date();
      const created: User = {
        id: randomUUID(),
        email: input.email,
        emailVerifiedAt: input.emailVerifiedAt,
        fullName: input.fullName,
        phone: null,
        dateOfBirth: null,
        role: input.role,
        cinemaId: input.cinemaId ?? null,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      users.push(created);
      return { ...created };
    },
    async updateProfile(id, params: UpdateProfileParams) {
      const found = users.find((u) => u.id === id);
      if (!found) return undefined;
      if (params.fullName !== undefined) found.fullName = params.fullName;
      found.updatedAt = new Date();
      return { ...found };
    },
    async markEmailVerified(id, at) {
      const found = users.find((u) => u.id === id);
      if (found && found.emailVerifiedAt === null) {
        found.emailVerifiedAt = at;
        found.updatedAt = at;
      }
    },
    getById(id) {
      const found = users.find((u) => u.id === id);
      return found && { ...found };
    },
  };

  const authRepo: Pick<
    AuthRepository,
    'createPasswordIdentity' | 'lockPasswordIdentity' | 'updatePasswordHash'
  > & {
    getPasswordIdentity(userId: string): AuthIdentity | undefined;
  } = {
    async createPasswordIdentity(userId, secretHash) {
      identities.push({ id: randomUUID(), userId, provider: 'password', secretHash });
    },
    async lockPasswordIdentity(userId) {
      const found = identities.find((i) => i.userId === userId && i.provider === 'password');
      return found && { ...found };
    },
    async updatePasswordHash(id, secretHash) {
      const found = identities.find((i) => i.id === id);
      if (found) found.secretHash = secretHash;
    },
    getPasswordIdentity(userId) {
      const found = identities.find((i) => i.userId === userId && i.provider === 'password');
      return found && { ...found };
    },
  };

  return { usersRepo, authRepo };
}

describe('RegistrationService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(initialUsers: readonly User[] = []) {
    const { usersRepo, authRepo } = createInMemoryRepos(initialUsers);
    const otpStore = createFakeOtpStore();
    const otp = new OtpService(otpStore, { secret: TEST_OTP_SECRET });
    const sentEmails: AuthEmailInput[] = [];
    const mailer = {
      async send(input: AuthEmailInput) {
        sentEmails.push(input);
        return { id: randomUUID() };
      },
    };
    const createSession = vi
      .fn<AuthService['createSession']>()
      .mockImplementation(async (_trx, userId) => {
        const session = makeSession({ userId, createdAt: new Date() });
        const result: SignInResult = {
          session,
          refreshToken: 'refresh-token-fixture',
          accessToken: 'access-token-fixture',
          expiresIn: 900,
        };
        return result;
      });
    const auth = { createSession } as unknown as AuthService;

    const service = new RegistrationService(
      fakeDb,
      transactionRepo(fakeTrx, usersRepo, ['findByEmail']) as unknown as AuthUsers,
      transactionRepo(fakeTrx, authRepo, []) as unknown as AuthRepository,
      auth,
      otp,
      mailer,
    );

    return { usersRepo, authRepo, otp, sentEmails, createSession, service };
  }

  it('creates an unverified customer, hashes password with bcrypt cost 12, and emails an OTP', async () => {
    const { usersRepo, authRepo, sentEmails, service } = setup();

    const result = await service.register({
      email: 'new@example.com',
      password: 'first-password-123',
      fullName: 'Nguyễn Văn An',
      requestId: 'req-reg-1',
    });

    expect(result).toEqual({ email: 'new@example.com' });
    const created = await usersRepo.findByEmail('new@example.com');
    expect(created).toMatchObject({
      email: 'new@example.com',
      fullName: 'Nguyễn Văn An',
      role: 'customer',
      status: 'active',
      emailVerifiedAt: null,
    });

    const identity = authRepo.getPasswordIdentity(created!.id);
    expect(identity?.secretHash).toMatch(/^\$2[ab]\$12\$/);
    expect(await verifyPassword('first-password-123', identity?.secretHash ?? null)).toBe(true);

    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]).toMatchObject({
      template: 'email-verification',
      to: 'new@example.com',
      data: {
        fullName: 'Nguyễn Văn An',
        expiresInMinutes: OTP_TTL_MINUTES,
      },
      requestId: 'req-reg-1',
    });
    expect(sentEmails[0]?.data.code).toMatch(OTP_CODE_PATTERN);
  }, 15_000);

  it('updates fullName and password and resends OTP when the existing email is unverified', async () => {
    const { usersRepo, authRepo, sentEmails, service } = setup();

    await service.register({
      email: 'pending@example.com',
      password: 'old-password-123',
      fullName: 'Old Name',
    });
    const initialUser = await usersRepo.findByEmail('pending@example.com');
    const firstCode = sentEmails[0]!.data.code;

    // Advance past the 60-second resend cooldown.
    vi.advanceTimersByTime(61_000);

    const second = await service.register({
      email: 'pending@example.com',
      password: 'updated-password-456',
      fullName: 'Updated Name',
    });

    expect(second).toEqual({ email: 'pending@example.com' });
    const refreshedUser = usersRepo.getById(initialUser!.id);
    expect(refreshedUser?.fullName).toBe('Updated Name');
    expect(refreshedUser?.emailVerifiedAt).toBeNull();

    const identity = authRepo.getPasswordIdentity(initialUser!.id);
    expect(await verifyPassword('updated-password-456', identity?.secretHash ?? null)).toBe(true);
    expect(await verifyPassword('old-password-123', identity?.secretHash ?? null)).toBe(false);

    expect(sentEmails).toHaveLength(2);
    expect(sentEmails[1]?.data.fullName).toBe('Updated Name');
    expect(firstCode).toMatch(OTP_CODE_PATTERN);
  }, 15_000);

  it('rejects already-verified emails with 409 USER.EMAIL_TAKEN without sending mail', async () => {
    const verified = makeUser({
      email: 'verified@example.com',
      emailVerifiedAt: new Date('2026-12-01T00:00:00.000Z'),
    });
    const { sentEmails, service } = setup([verified]);

    await expect(
      service.register({
        email: 'verified@example.com',
        password: 'some-password-123',
        fullName: 'Someone Else',
      }),
    ).rejects.toBeInstanceOf(UserEmailTakenException);

    expect(sentEmails).toHaveLength(0);
  });

  it('keeps the original password and name when re-registration hits the OTP cooldown', async () => {
    const { usersRepo, authRepo, sentEmails, service } = setup();
    const email = 'cooldown@example.com';
    const originalPassword = 'some-password-123';

    await service.register({
      email,
      password: originalPassword,
      fullName: 'An',
    });

    await expect(
      service.register({
        email,
        password: 'some-password-456',
        fullName: 'Bình',
      }),
    ).rejects.toBeInstanceOf(OtpResendTooSoonException);

    const user = await usersRepo.findByEmail(email);
    const identity = authRepo.getPasswordIdentity(user!.id);
    expect(await verifyPassword(originalPassword, identity?.secretHash ?? null)).toBe(true);
    expect(user?.fullName).toBe('An');
    expect(sentEmails).toHaveLength(1);
  }, 15_000);

  it('verifies a valid code, marks emailVerifiedAt, and opens a non-remembered session', async () => {
    const unverified = makeUser({ email: 'verify@example.com', emailVerifiedAt: null });
    const { usersRepo, sentEmails, createSession, service } = setup([unverified]);
    await service.register({
      email: unverified.email,
      password: 'original-password-123',
      fullName: unverified.fullName,
    });
    const code = sentEmails[0]!.data.code;
    const client: ClientInfo = { userAgent: 'Mozilla/5.0', ipAddress: '203.0.113.5' };

    const result = await service.verifyEmail({
      email: 'verify@example.com',
      code,
      client,
    });

    expect(result.accessToken).toBe('access-token-fixture');
    expect(usersRepo.getById(unverified.id)?.emailVerifiedAt).toEqual(NOW);
    expect(createSession).toHaveBeenCalledTimes(1);
    expect(createSession).toHaveBeenCalledWith(fakeTrx, unverified.id, {
      remember: false,
      client,
    });
  });

  it('rejects an OTP whose version does not match the locked password identity', async () => {
    const user = makeUser({ emailVerifiedAt: null });
    const { authRepo, usersRepo, otp, createSession, service } = setup([user]);
    await (authRepo as unknown as AuthRepository<Tx>).createPasswordIdentity(
      user.id,
      'stored-password-hash',
    );
    vi.spyOn(otp, 'verifyCode').mockResolvedValueOnce('other-password-version');

    await expect(
      service.verifyEmail({
        email: user.email,
        code: '123456',
        client: { userAgent: null, ipAddress: null },
      }),
    ).rejects.toBeInstanceOf(OtpInvalidException);

    expect(usersRepo.getById(user.id)?.emailVerifiedAt).toBeNull();
    expect(createSession).not.toHaveBeenCalled();
  });

  it('returns the same 422 AUTH.OTP_INVALID for wrong code, unknown email, and verified email', async () => {
    const unverified = makeUser({ email: 'pending@example.com', emailVerifiedAt: null });
    const verified = makeUser({
      email: 'done@example.com',
      emailVerifiedAt: new Date('2026-12-01T00:00:00.000Z'),
    });
    const { otp, createSession, service } = setup([unverified, verified]);
    const code = await otp.issueCode({ subject: unverified.id, purpose: 'email_verification' });
    const wrong = code === '000000' ? '999999' : '000000';
    const client: ClientInfo = { userAgent: null, ipAddress: null };

    for (const attempt of [
      { email: 'pending@example.com', code: wrong },
      { email: 'unknown@example.com', code },
      { email: 'done@example.com', code },
    ]) {
      await expect(service.verifyEmail({ ...attempt, client })).rejects.toMatchObject({
        code: AUTH_ERROR_CODE.OTP_INVALID,
      });
      await expect(service.verifyEmail({ ...attempt, client })).rejects.toBeInstanceOf(
        OtpInvalidException,
      );
    }

    expect(createSession).not.toHaveBeenCalled();
  });

  it('locks out on the 5th wrong verification attempt and blocks banned accounts with 403', async () => {
    const unverified = makeUser({ email: 'attempts@example.com', emailVerifiedAt: null });
    const banned = makeUser({
      email: 'banned@example.com',
      emailVerifiedAt: null,
      status: 'banned',
    });
    const { otp, service } = setup([unverified, banned]);
    const actual = await otp.issueCode({ subject: unverified.id, purpose: 'email_verification' });
    const wrong = actual === '000000' ? '999999' : '000000';
    const client: ClientInfo = { userAgent: null, ipAddress: null };

    for (let i = 0; i < 4; i++) {
      await expect(
        service.verifyEmail({ email: 'attempts@example.com', code: wrong, client }),
      ).rejects.toBeInstanceOf(OtpInvalidException);
    }
    await expect(
      service.verifyEmail({ email: 'attempts@example.com', code: wrong, client }),
    ).rejects.toBeInstanceOf(OtpAttemptsExceededException);

    const bannedCode = await otp.issueCode({ subject: banned.id, purpose: 'email_verification' });
    await expect(
      service.verifyEmail({ email: 'banned@example.com', code: bannedCode, client }),
    ).rejects.toBeInstanceOf(AccountBannedException);
  });

  it('resends only for unverified active accounts and stays silent otherwise', async () => {
    const unverified = makeUser({ email: 'pending@example.com', emailVerifiedAt: null });
    const verified = makeUser({
      email: 'verified@example.com',
      emailVerifiedAt: new Date('2026-12-01T00:00:00.000Z'),
    });
    const banned = makeUser({
      email: 'banned@example.com',
      emailVerifiedAt: null,
      status: 'banned',
    });
    const { authRepo, sentEmails, service } = setup([unverified, verified, banned]);
    await (authRepo as unknown as AuthRepository<Tx>).createPasswordIdentity(
      unverified.id,
      'stored-password-hash',
    );

    await service.resendVerification({ email: 'unknown@example.com' });
    await service.resendVerification({ email: 'verified@example.com' });
    await service.resendVerification({ email: 'banned@example.com' });
    expect(sentEmails).toHaveLength(0);

    await service.resendVerification({ email: 'pending@example.com', requestId: 'req-resend-1' });
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]).toMatchObject({
      template: 'email-verification',
      to: 'pending@example.com',
      requestId: 'req-resend-1',
    });
  });
});
