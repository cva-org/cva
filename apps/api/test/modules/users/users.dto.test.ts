import { describe, expect, it } from 'vitest';
import {
  BanUserDto,
  ChangeUserRoleDto,
  CreateUserDto,
  ListUsersQueryDto,
  UpdateUserDto,
  UserAdminDto,
} from '#/modules/users/dto/users.dto.js';
import { parseDto } from './support/parse-dto.js';
import { makeUser } from './support/users.js';

const user = makeUser({
  email: 'an@example.com',
  fullName: 'An',
  dateOfBirth: '2000-02-29',
});

describe('toUserAdminDto', () => {
  it('turns dates into ISO strings and hides when the email was verified', async () => {
    expect(UserAdminDto.from({ ...user, providers: ['google', 'password'] })).toEqual({
      id: user.id,
      email: 'an@example.com',
      fullName: 'An',
      phone: null,
      dateOfBirth: '2000-02-29',
      role: 'customer',
      cinemaId: null,
      status: 'active',
      emailVerified: true,
      hasPassword: true,
      providers: ['google', 'password'],
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
  });
});

describe('toUserAdminDto providers', () => {
  it.each([
    [['google'] as const, false],
    [[] as const, false],
    [['password'] as const, true],
  ])('%j has password: %s', (providers, hasPassword) => {
    expect(UserAdminDto.from({ ...user, providers: [...providers] })).toMatchObject({
      providers,
      hasPassword,
    });
  });
});

describe('ListUsersQueryDto', () => {
  it('applies defaults', async () => {
    expect((await parseDto(ListUsersQueryDto, {})).data).toMatchObject({
      page: 1,
      limit: 20,
      sort: ['createdAt:desc'],
    });
  });

  it('rejects unknown roles, statuses, sort fields and NUL characters', async () => {
    expect((await parseDto(ListUsersQueryDto, { role: 'root' })).success).toBe(false);
    expect((await parseDto(ListUsersQueryDto, { status: 'locked' })).success).toBe(false);
    expect((await parseDto(ListUsersQueryDto, { sort: 'passwordHash:asc' })).success).toBe(false);
    expect((await parseDto(ListUsersQueryDto, { q: 'a\0b' })).success).toBe(false);
    expect((await parseDto(ListUsersQueryDto, { limit: '101' })).success).toBe(false);
  });

  it('reads emailVerified as a boolean, and only true or false', async () => {
    expect((await parseDto(ListUsersQueryDto, { emailVerified: 'true' })).data?.emailVerified).toBe(
      true,
    );
    expect(
      (await parseDto(ListUsersQueryDto, { emailVerified: 'false' })).data?.emailVerified,
    ).toBe(false);
    expect((await parseDto(ListUsersQueryDto, {})).data?.emailVerified).toBeUndefined();
    expect((await parseDto(ListUsersQueryDto, { emailVerified: 'yes' })).success).toBe(false);
  });
});

describe('UpdateUserDto', () => {
  it('lowercases the email and keeps only known fields', async () => {
    expect(
      (await parseDto(UpdateUserDto, { email: ' An@Example.com ', phone: null, role: 'admin' }))
        .data,
    ).toEqual({ email: 'an@example.com', phone: null });
  });

  it('rejects an empty body, a bad email and the same bad values as PATCH /me', async () => {
    for (const body of [
      {},
      { role: 'admin' },
      { email: 'not-an-email' },
      { email: null },
      { fullName: ' ' },
      { phone: '123' },
      { dateOfBirth: '1899-12-31' },
    ]) {
      expect((await parseDto(UpdateUserDto, body)).success).toBe(false);
    }
  });
});

describe('ChangeUserRoleDto', () => {
  it('accepts known roles only', async () => {
    expect((await parseDto(ChangeUserRoleDto, { role: 'manager' })).success).toBe(true);
    expect((await parseDto(ChangeUserRoleDto, { role: 'root' })).success).toBe(false);
    expect((await parseDto(ChangeUserRoleDto, {})).success).toBe(false);
  });
});

describe('BanUserDto', () => {
  it('accepts an empty body and a blank reason as no reason', async () => {
    for (const body of [{}, { reason: '  ' }]) {
      expect((await parseDto(BanUserDto, body)).data?.reason).toBeUndefined();
    }
  });

  it('trims the reason and limits it to 500 characters', async () => {
    expect((await parseDto(BanUserDto, { reason: ' Spam ' })).data).toEqual({ reason: 'Spam' });
    expect((await parseDto(BanUserDto, { reason: 'a'.repeat(500) })).success).toBe(true);
    expect((await parseDto(BanUserDto, { reason: 'a'.repeat(501) })).success).toBe(false);
  });
});

describe('CreateUserDto', () => {
  const body = {
    email: 'LeTan@Cinova.vn',
    fullName: 'Le Tan',
    role: 'staff',
    password: 'secret-123',
  };

  it('accepts employee roles and lowercases the email', async () => {
    for (const role of ['staff', 'manager', 'admin']) {
      expect((await parseDto(CreateUserDto, { ...body, role })).data).toMatchObject({
        email: 'letan@cinova.vn',
        role,
      });
    }
  });

  it('rejects customers and short passwords', async () => {
    expect((await parseDto(CreateUserDto, { ...body, role: 'customer' })).success).toBe(false);
    expect((await parseDto(CreateUserDto, { ...body, password: 'short' })).success).toBe(false);
  });
});
