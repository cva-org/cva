import { isEmail } from 'class-validator';
import { ServiceUnavailableException } from '@repo/backend';
import { createRemoteJWKSet, errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { GoogleEmailNotVerifiedException, GoogleTokenInvalidException } from './auth.errors.js';

/** Google signs ID tokens with either form of its issuer. */
export const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const GOOGLE_JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs');
const GOOGLE_ALGORITHMS = ['RS256'];

/** Who Google says signed in. */
export type GoogleProfile = {
  /** Google's stable account id (`sub`); the email can change, this cannot. */
  subject: string;
  /** Lower case. */
  email: string;
  name: string | null;
};

const EMAIL_MAX = 254;
const SUBJECT_MAX = 255;

/** Turns verified ID-token claims into a profile, or rejects them. */
export function toGoogleProfile(payload: JWTPayload): GoogleProfile {
  const { sub, email, email_verified: verified, name } = payload;
  if (
    typeof sub !== 'string' ||
    sub.length === 0 ||
    sub.length > SUBJECT_MAX ||
    !isEmail(email) ||
    typeof email !== 'string' ||
    email.length > EMAIL_MAX ||
    (verified !== undefined && typeof verified !== 'boolean') ||
    (name !== undefined && typeof name !== 'string')
  ) {
    throw new GoogleTokenInvalidException();
  }
  // An unverified email may belong to someone else, so it must not sign in or link an account.
  if (verified !== true) throw new GoogleEmailNotVerifiedException();

  return {
    subject: sub,
    email: email.toLowerCase(),
    name: name?.trim() || null,
  };
}

/** Verifies the `credential` the Google button (Google Identity Services) gives the web. */
export class GoogleIdTokenVerifier {
  /** `keys` defaults to Google's published keys, fetched once and cached by jose. */
  constructor(
    private readonly clientId: string | undefined,
    private readonly keys: JWTVerifyGetKey = createRemoteJWKSet(GOOGLE_JWKS_URL),
  ) {}

  async verify(credential: string): Promise<GoogleProfile> {
    if (!this.clientId) {
      throw new ServiceUnavailableException({ message: 'Google sign-in is not configured' });
    }

    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(credential, this.keys, {
        issuer: GOOGLE_ISSUERS,
        audience: this.clientId,
        algorithms: GOOGLE_ALGORITHMS,
      }));
    } catch (err) {
      if (err instanceof errors.JWKSTimeout || !(err instanceof errors.JOSEError)) {
        // Google's keys could not be downloaded: not the user's fault.
        throw new ServiceUnavailableException({ message: 'Google sign-in is unavailable' });
      }
      throw new GoogleTokenInvalidException();
    }
    return toGoogleProfile(payload);
  }
}
