import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { PASSWORD_MAX_BYTES, PASSWORD_MIN_BYTES } from '@repo/contracts';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, Matches, MaxLength, ValidateBy } from 'class-validator';
import { OTP_CODE_PATTERN } from '../otp.service.js';

const EMAIL_MAX_LENGTH = 254;

/** Trimmed and lower-cased before validation. */
export function EmailField() {
  return applyDecorators(
    ApiProperty({ type: String, format: 'email', maxLength: EMAIL_MAX_LENGTH }),
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim().toLowerCase() : value,
    ),
    IsEmail({ allow_utf8_local_part: false }),
    MaxLength(EMAIL_MAX_LENGTH),
  );
}

function MaxPasswordBytes() {
  return ValidateBy({
    name: 'maxPasswordBytes',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && Buffer.byteLength(value) <= PASSWORD_MAX_BYTES,
      defaultMessage: () => `Password must be at most ${PASSWORD_MAX_BYTES} bytes`,
    },
  });
}

function MinPasswordBytes() {
  return ValidateBy({
    name: 'minPasswordBytes',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && Buffer.byteLength(value) >= PASSWORD_MIN_BYTES,
      defaultMessage: () => `Password must be at least ${PASSWORD_MIN_BYTES} bytes`,
    },
  });
}

/** An existing password: only the upper limit applies. */
export function PasswordField() {
  return applyDecorators(
    ApiProperty({
      type: String,
      minLength: 1,
      description: `Password, at most ${PASSWORD_MAX_BYTES} UTF-8 bytes.`,
    }),
    IsString(),
    IsNotEmpty(),
    MaxPasswordBytes(),
  );
}

export function NewPasswordField(label = 'New password') {
  return applyDecorators(
    ApiProperty({
      type: String,
      description: `${label}, ${PASSWORD_MIN_BYTES}–${PASSWORD_MAX_BYTES} UTF-8 bytes.`,
    }),
    IsString(),
    MinPasswordBytes(),
    MaxPasswordBytes(),
  );
}

export function OtpCodeField() {
  return applyDecorators(
    ApiProperty({ type: String, pattern: OTP_CODE_PATTERN.source, example: '123456' }),
    IsString(),
    Matches(OTP_CODE_PATTERN, { message: 'Must be a 6-digit verification code' }),
  );
}
