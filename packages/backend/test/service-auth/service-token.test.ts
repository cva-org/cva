import { createHmac, generateKeyPairSync, type KeyObject } from 'node:crypto';
import { decodeJwt, SignJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createServiceTokenSigner,
  importServicePrivateKey,
  importServicePublicKey,
  parseEnv,
  ServicePrivateKeyEnv,
  ServicePublicKeyEnv,
  type ServiceScopeName,
  verifyServiceToken,
} from '../../src/index.js';

const api = generateKeyPairSync('ed25519');
const payment = generateKeyPairSync('ed25519');
const NOW = new Date('2027-01-05T10:00:00Z');
const now = NOW.getTime() / 1000;

const verify = (token: string) =>
  verifyServiceToken(token, {
    audience: 'notification',
    scope: 'emails:send',
    trustedKeys: { api: api.publicKey },
  });

const claims = {
  iss: 'api',
  aud: 'notification' as unknown,
  scope: 'emails:send',
  iat: now,
  exp: now + 60,
};
type Claims = { [name in keyof typeof claims]?: unknown } & { nbf?: unknown };
const sign = (changes: Claims = {}, key: KeyObject = api.privateKey) =>
  new SignJWT({ ...claims, ...changes } as Record<string, unknown>)
    .setProtectedHeader({ alg: 'EdDSA' })
    .sign(key);

describe('service tokens', () => {
  beforeEach(() => vi.useFakeTimers({ now: NOW, toFake: ['Date'] }));
  afterEach(() => vi.useRealTimers());

  it('signs a token for one service and scope that lives 60 seconds', async () => {
    const token = await createServiceTokenSigner('api', api.privateKey)(
      'notification',
      'emails:send',
    );
    expect(decodeJwt(token)).toEqual(claims);
    expect(await verify(token)).toBe(true);
  });

  it('accepts the token until it expires, with 5 seconds of clock difference', async () => {
    const token = await sign();
    vi.setSystemTime((now + 65) * 1000);
    expect(await verify(token)).toBe(true);
    vi.setSystemTime((now + 66) * 1000);
    expect(await verify(token)).toBe(false);
  });

  it.each<[string, Claims]>([
    ['another audience', { aud: 'api' }],
    ['no audience', { aud: undefined }],
    ['no scope', { scope: undefined }],
    ['an unknown scope', { scope: 'emails:read' }],
    ['an unknown issuer', { iss: 'web' }],
    ['an issuer without a trusted key', { iss: 'payment' }],
    ['no issue time', { iat: undefined }],
    ['no expiry', { exp: undefined }],
    ['an expired lifetime', { iat: now - 120, exp: now - 60 }],
    ['a lifetime over 60 seconds', { exp: now + 61 }],
    ['an issue time in the future', { iat: now + 6, exp: now + 60 }],
    ['a start time in the future', { nbf: now + 6 }],
  ])('refuses %s', async (_name, changes) => {
    expect(await verify(await sign(changes))).toBe(false);
  });

  it('refuses a token whose scope is not the one the route asks for', async () => {
    const accepted = await verifyServiceToken(await sign(), {
      audience: 'notification',
      // Stands for a second scope; only one exists for now.
      scope: 'payments:create' as ServiceScopeName,
      trustedKeys: { api: api.publicKey },
    });
    expect(accepted).toBe(false);
  });

  it('refuses a token signed with another key', async () => {
    expect(await verify(await sign({}, payment.privateKey))).toBe(false);
  });

  it('refuses changed claims', async () => {
    const [header, , signature] = (await sign({ aud: 'api' })).split('.');
    const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
    expect(await verify(`${header}.${body}.${signature}`)).toBe(false);
  });

  it.each(['HS256', 'none'])('refuses the %s algorithm', async (alg) => {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const input = `${encode({ alg })}.${encode(claims)}`;
    // The classic confusion attack: the public key used as an HMAC secret.
    const secret = api.publicKey.export({ type: 'spki', format: 'der' });
    const signature =
      alg === 'none' ? '' : createHmac('sha256', secret).update(input).digest('base64url');
    expect(await verify(`${input}.${signature}`)).toBe(false);
  });

  it('refuses text that is not a token', async () => {
    expect(await verify('not-a-token')).toBe(false);
  });
});

describe('service keys', () => {
  const pem = ({ privateKey, publicKey }: { privateKey: KeyObject; publicKey: KeyObject }) => ({
    PRIVATE: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
    PUBLIC: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
  });

  class KeyEnv {
    @ServicePrivateKeyEnv()
    PRIVATE!: string;

    @ServicePublicKeyEnv()
    PUBLIC!: string;
  }

  it('reads base64 DER keys', () => {
    const { PRIVATE, PUBLIC } = parseEnv(KeyEnv, pem(api));
    expect(importServicePrivateKey(PRIVATE).equals(api.privateKey)).toBe(true);
    expect(importServicePublicKey(PUBLIC).equals(api.publicKey)).toBe(true);
  });

  it('refuses another curve and swapped keys', () => {
    const ec = pem(generateKeyPairSync('ec', { namedCurve: 'P-256' }));
    expect(() => importServicePrivateKey(ec.PRIVATE)).toThrow('Expected an Ed25519 private key');
    expect(() => importServicePublicKey(ec.PUBLIC)).toThrow('Expected an Ed25519 public key');
    const { PRIVATE, PUBLIC } = pem(api);
    expect(() => parseEnv(KeyEnv, { PRIVATE: PUBLIC, PUBLIC: PRIVATE })).toThrow(
      /PRIVATE[^]*PUBLIC/,
    );
    expect(() => createServiceTokenSigner('api', api.publicKey)).toThrow(TypeError);
  });
});
