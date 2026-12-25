import { validateDto, ValidationException } from '@repo/backend';
import { describe, expect, it } from 'vitest';
import {
  ChangePasswordBodyDto,
  ForgotPasswordBodyDto,
  ResetPasswordBodyDto,
} from '#/modules/auth/dto/password.dto.js';
import { RegisterBodyDto, VerifyEmailBodyDto } from '#/modules/auth/dto/registration.dto.js';
import { GoogleSignInBodyDto, LoginBodyDto } from '#/modules/auth/dto/sign-in.dto.js';

const register = { email: 'a@example.com', password: 'valid-password', fullName: 'An' };

describe('login body', () => {
  it('normalizes the email, defaults remember and drops unknown fields', async () => {
    const body = await validateDto(LoginBodyDto, {
      email: ' AN@Example.com ',
      password: 'x',
      role: 'admin',
    });
    expect({ ...body }).toEqual({ email: 'an@example.com', password: 'x', remember: false });
  });

  it.each([
    { email: 'bad', password: 'x' },
    { email: `${'a'.repeat(250)}@example.com`, password: 'x' },
    { email: 'a@example.com', password: '' },
    { email: 'a@example.com', password: 'a'.repeat(73) },
    { email: 'a@example.com', password: 1 },
    { email: 'a@example.com', password: 'x', remember: null },
    { email: 'a@example.com', password: 'x', remember: 'true' },
    {},
  ])('rejects %j', async (body) => {
    await expect(validateDto(LoginBodyDto, body)).rejects.toBeInstanceOf(ValidationException);
  });
});

describe('google body', () => {
  it('limits the credential length', async () => {
    await expect(
      validateDto(GoogleSignInBodyDto, { credential: 'a'.repeat(4096), remember: true }),
    ).resolves.toMatchObject({ remember: true });
    for (const credential of ['', 'a'.repeat(4097), undefined])
      await expect(validateDto(GoogleSignInBodyDto, { credential })).rejects.toBeInstanceOf(
        ValidationException,
      );
  });
});

describe('new passwords', () => {
  // 'ậ' is 3 UTF-8 bytes.
  it.each(['12345678', 'a'.repeat(72), 'mật123', 'ậ'.repeat(24)])(
    'accepts 8–72 UTF-8 byte password %j',
    async (password) => {
      await expect(validateDto(RegisterBodyDto, { ...register, password })).resolves.toBeDefined();
    },
  );

  it.each(['', '1234567', 'a'.repeat(73), 'mật12', 'ậ'.repeat(25)])(
    'rejects out-of-range UTF-8 byte password %j',
    async (newPassword) => {
      await expect(
        validateDto(ChangePasswordBodyDto, { currentPassword: 'x', newPassword }),
      ).rejects.toMatchObject({ details: [{ field: 'newPassword' }] });
    },
  );

  it('lets a short currentPassword pass so the service returns 422', async () => {
    const newPassword = 'valid-new-password';
    await expect(
      validateDto(ChangePasswordBodyDto, { currentPassword: 'short', newPassword }),
    ).resolves.toBeDefined();
    await expect(
      validateDto(ChangePasswordBodyDto, { currentPassword: '', newPassword }),
    ).rejects.toBeInstanceOf(ValidationException);
  });
});

describe('registration and reset bodies', () => {
  it('trims the full name and limits its length', async () => {
    await expect(
      validateDto(RegisterBodyDto, { ...register, fullName: '  Nguyễn Văn An  ' }),
    ).resolves.toMatchObject({ fullName: 'Nguyễn Văn An' });
    for (const fullName of ['   ', 'a'.repeat(101)])
      await expect(validateDto(RegisterBodyDto, { ...register, fullName })).rejects.toBeInstanceOf(
        ValidationException,
      );
  });

  it('needs a 6-digit code', async () => {
    await expect(
      validateDto(VerifyEmailBodyDto, { email: ' USER@Example.COM ', code: '004219' }),
    ).resolves.toMatchObject({ email: 'user@example.com', code: '004219' });
    for (const code of ['12345', '1234567', 'abcdef', 123456])
      await expect(
        validateDto(ResetPasswordBodyDto, {
          email: 'a@example.com',
          code,
          newPassword: 'valid-password',
        }),
      ).rejects.toBeInstanceOf(ValidationException);
  });

  it('normalizes the forgot-password email', async () => {
    await expect(
      validateDto(ForgotPasswordBodyDto, { email: ' User@Example.COM ' }),
    ).resolves.toMatchObject({ email: 'user@example.com' });
  });
});
