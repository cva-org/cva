import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';
import { compactVerify, decodeJwt, type JWTPayload, SignJWT } from 'jose';
import { SERVICE_NAMES, type ServiceName } from '../config/service-name.js';

export const SERVICE_SCOPES = ['emails:send'] as const;
export type ServiceScopeName = (typeof SERVICE_SCOPES)[number];

const ALGORITHM = 'EdDSA';
const SERVICE_TOKEN_TTL_SECONDS = 60;
const CLOCK_TOLERANCE_SECONDS = 5;

/** Imports an Ed25519 private key encoded as base64 PKCS#8 DER. */
export function importServicePrivateKey(base64: string): KeyObject {
  const key = createPrivateKey({
    key: Buffer.from(base64, 'base64'),
    format: 'der',
    type: 'pkcs8',
  });
  if (key.asymmetricKeyType !== 'ed25519') throw new TypeError('Expected an Ed25519 private key');
  return key;
}

/** Imports an Ed25519 public key encoded as base64 SPKI DER. */
export function importServicePublicKey(base64: string): KeyObject {
  const key = createPublicKey({ key: Buffer.from(base64, 'base64'), format: 'der', type: 'spki' });
  if (key.asymmetricKeyType !== 'ed25519') throw new TypeError('Expected an Ed25519 public key');
  return key;
}

export type ServiceTokenSigner = (
  audience: ServiceName,
  scope: ServiceScopeName,
) => Promise<string>;

/** Signs a service token for use in the Authorization bearer header. */
export function createServiceTokenSigner(
  issuer: ServiceName,
  privateKey: KeyObject,
): ServiceTokenSigner {
  if (privateKey.type !== 'private' || privateKey.asymmetricKeyType !== 'ed25519') {
    throw new TypeError('Expected an Ed25519 private key');
  }

  return async (audience, scope) => {
    const issuedAt = Math.floor(Date.now() / 1000);
    return new SignJWT({ scope })
      .setProtectedHeader({ alg: ALGORITHM, typ: 'JWT' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + SERVICE_TOKEN_TTL_SECONDS)
      .sign(privateKey);
  };
}

export type ServiceTokenOptions = {
  audience: ServiceName;
  trustedKeys: Partial<Record<ServiceName, KeyObject>>;
};

/** True for a valid token from a trusted issuer for this audience and scope. */
export async function verifyServiceToken(
  token: string,
  { audience, scope, trustedKeys }: ServiceTokenOptions & { scope: ServiceScopeName },
): Promise<boolean> {
  try {
    const claims = readClaims(decodeJwt(token));
    if (!claims) return false;

    const { iss, aud, scope: tokenScope, iat, exp, nbf } = claims;
    const key = Object.hasOwn(trustedKeys, iss) ? trustedKeys[iss] : undefined;
    if (key?.type !== 'public' || key.asymmetricKeyType !== 'ed25519') return false;

    const { protectedHeader } = await compactVerify(token, key, { algorithms: [ALGORITHM] });
    if (protectedHeader.b64 === false) return false;

    const now = Math.floor(Date.now() / 1000);
    const lifetime = exp - iat;
    return (
      aud.includes(audience) &&
      tokenScope === scope &&
      lifetime > 0 &&
      lifetime <= SERVICE_TOKEN_TTL_SECONDS &&
      iat <= now + CLOCK_TOLERANCE_SECONDS &&
      exp >= now - CLOCK_TOLERANCE_SECONDS &&
      (nbf === undefined || nbf <= now + CLOCK_TOLERANCE_SECONDS)
    );
  } catch {
    return false;
  }
}

function readClaims(payload: JWTPayload) {
  const { iss, aud, scope, iat, exp, nbf } = payload;
  const issuer = SERVICE_NAMES.find((name) => name === iss);
  const audiences = typeof aud === 'string' ? [aud] : aud;
  if (!issuer || !audiences || !audiences.every((value) => typeof value === 'string')) return null;
  if (!SERVICE_SCOPES.some((value) => value === scope)) return null;
  if (!isInteger(iat) || !isInteger(exp) || (nbf !== undefined && !isInteger(nbf))) return null;
  return { iss: issuer, aud: audiences, scope, iat, exp, nbf };
}

function isInteger(value: unknown): value is number {
  return Number.isInteger(value);
}
