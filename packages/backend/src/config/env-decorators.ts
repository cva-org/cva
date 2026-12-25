import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, Max, Min, ValidateBy } from 'class-validator';
import { importServicePrivateKey, importServicePublicKey } from '../service-auth/service-token.js';

/** An integer variable; the text must be a whole number. */
export const IntEnv = (min: number, max = Number.MAX_SAFE_INTEGER) =>
  applyDecorators(
    Transform(({ value }) => (typeof value === 'string' ? Number(value) : value)),
    IsInt(),
    Min(min),
    Max(max),
  );

const TRUE_WORDS = ['true', '1', 'yes', 'on'];
const FALSE_WORDS = ['false', '0', 'no', 'off'];

export const BooleanEnv = () =>
  applyDecorators(
    Transform(({ value }) => {
      const word = String(value).toLowerCase();
      if (TRUE_WORDS.includes(word)) return true;
      return FALSE_WORDS.includes(word) ? false : value;
    }),
    IsBoolean(),
  );

/** Comma-separated origins. */
export const OriginListEnv = () =>
  applyDecorators(
    Transform(({ value }) =>
      typeof value === 'string'
        ? value
            .split(',')
            .map((origin) => origin.trim())
            .filter(Boolean)
        : value,
    ),
    keyRule(
      'isOriginList',
      'Expected a list of http(s) origins',
      (value) => Array.isArray(value) && value.every(isOrigin),
    ),
  );

export const ServicePrivateKeyEnv = () =>
  keyRule('isServicePrivateKey', 'Expected an Ed25519 private key', (value) =>
    imports(importServicePrivateKey, value),
  );

export const ServicePublicKeyEnv = () =>
  keyRule('isServicePublicKey', 'Expected an Ed25519 public key', (value) =>
    imports(importServicePublicKey, value),
  );

/** `localhost` and Compose service names are valid hosts here. */
export const UrlEnv = (...protocols: string[]) =>
  keyRule('isUrl', `Expected a URL with ${protocols.join(' or ')}`, (value) => {
    if (typeof value !== 'string' || !URL.canParse(value)) return false;
    return protocols.includes(new URL(value).protocol.slice(0, -1));
  });

function keyRule(name: string, message: string, validate: (value: unknown) => boolean) {
  return ValidateBy({ name, validator: { validate, defaultMessage: () => message } });
}

function isOrigin(value: unknown): boolean {
  if (typeof value !== 'string' || !URL.canParse(value)) return false;
  return /^https?:/.test(value) && new URL(value).origin === value;
}

function imports(read: (base64: string) => unknown, value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    read(value);
    return true;
  } catch {
    return false;
  }
}
