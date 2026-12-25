import { todayInVietnam } from '#/common/calendar.js';
import {
  ConfirmEmailChangeDto,
  MeDto,
  RequestEmailChangeDto,
  UpdateMeDto,
} from '#/modules/users/dto/me.dto.js';
import { parseDto } from './support/parse-dto.js';
import { makeUser } from './support/users.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const parse = (body: object) => parseDto(UpdateMeDto, body);

describe('PATCH /me body', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 2026-12-08 in Vietnam, still 2026-12-07 in UTC.
    vi.setSystemTime(new Date('2026-12-07T20:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it.each(['0901234567', '+84901234567', ' 0901234567 '])('accepts the phone %j', async (phone) => {
    expect((await parse({ phone })).data).toEqual({ phone: phone.trim() });
  });

  it.each(['090123456', '09012345678', '+849012345678', '84901234567', '09012345ab', ''])(
    'rejects the phone %j',
    async (phone) => {
      expect((await parse({ phone })).success).toBe(false);
    },
  );

  it('clears the phone and the date of birth with null', async () => {
    expect((await parse({ phone: null, dateOfBirth: null })).data).toEqual({
      phone: null,
      dateOfBirth: null,
    });
  });

  it('accepts today in Vietnam as a date of birth, but not tomorrow', async () => {
    expect((await parse({ dateOfBirth: '2026-12-08' })).success).toBe(true);
    expect((await parse({ dateOfBirth: '2026-12-09' })).success).toBe(false);
  });

  it.each(['1899-12-31', '2001-02-30', '08/12/2000', '2000-1-1'])(
    'rejects the date of birth %j',
    async (dateOfBirth) => {
      expect((await parse({ dateOfBirth })).success).toBe(false);
    },
  );

  it('accepts 1900-01-01 and a leap day', async () => {
    expect((await parse({ dateOfBirth: '1900-01-01' })).success).toBe(true);
    expect((await parse({ dateOfBirth: '2000-02-29' })).success).toBe(true);
  });

  it('trims the full name and keeps it between 1 and 100 characters', async () => {
    expect((await parse({ fullName: '  Lê Thanh Châu  ' })).data).toEqual({
      fullName: 'Lê Thanh Châu',
    });
    expect((await parse({ fullName: '   ' })).success).toBe(false);
    expect((await parse({ fullName: 'a'.repeat(100) })).success).toBe(true);
    expect((await parse({ fullName: 'a'.repeat(101) })).success).toBe(false);
  });

  it('rejects an empty body', async () => {
    expect((await parse({})).success).toBe(false);
  });

  it('drops fields a user may not change here', async () => {
    const body = { fullName: 'An', role: 'admin', status: 'banned', email: 'x@example.com' };

    expect((await parse(body)).data).toEqual({ fullName: 'An' });
    expect((await parse({ role: 'admin' })).success).toBe(false);
  });
});

describe('todayInVietnam', () => {
  it('uses the Vietnam date, seven hours ahead of UTC', () => {
    expect(todayInVietnam(new Date('2026-12-07T16:59:59Z'))).toBe('2026-12-07');
    expect(todayInVietnam(new Date('2026-12-07T17:00:00Z'))).toBe('2026-12-08');
  });
});

describe('MeDto.from', () => {
  it('exposes the profile fields only', () => {
    const user = makeUser({ phone: '0901234567', dateOfBirth: '2000-02-29' });

    expect(MeDto.from(user)).toEqual({
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      phone: '0901234567',
      dateOfBirth: '2000-02-29',
      role: 'customer',
      cinemaId: null,
      emailVerified: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    });
  });

  it('reports an unverified email as emailVerified: false', () => {
    const dto = MeDto.from(makeUser({ emailVerifiedAt: null }));

    expect(dto).toMatchObject({ emailVerified: false });
  });
});

describe('POST /me/email and POST /me/email/confirm bodies', async () => {
  it('trims and lowercases newEmail', async () => {
    expect(
      await parseDto(RequestEmailChangeDto, { newEmail: '  An.Nguyen@Example.COM  ' }),
    ).toMatchObject({
      success: true,
      data: { newEmail: 'an.nguyen@example.com' },
    });
    expect((await parseDto(RequestEmailChangeDto, { newEmail: 'not-an-email' })).success).toBe(
      false,
    );
  });

  it('accepts a 6-digit OTP code and rejects malformed codes', async () => {
    expect(await parseDto(ConfirmEmailChangeDto, { code: '004812' })).toMatchObject({
      success: true,
      data: { code: '004812' },
    });
    for (const code of ['', '12345', '1234567', '12345a', ' 123456']) {
      expect((await parseDto(ConfirmEmailChangeDto, { code })).success).toBe(false);
    }
  });
});
