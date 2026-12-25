import { Injectable } from '@nestjs/common';
import type { Env } from './env.js';

export const WEB_APPS = ['user', 'admin', 'staff'] as const;
export type WebApp = (typeof WEB_APPS)[number];

@Injectable()
export class ConfigService {
  readonly app;
  readonly auth;
  readonly notification;
  readonly tmdb;

  constructor(readonly env: Env) {
    this.app = Object.freeze({
      port: env.PORT,
      jobsEnabled: env.JOBS_ENABLED && env.NODE_ENV !== 'test',
      /** Number of proxies in front of the app. */
      trustProxy: env.TRUST_PROXY,
      corsOrigins: env.CORS_ORIGINS as readonly string[],
      webOrigins: Object.freeze({
        user: env.WEB_ORIGINS_USER,
        admin: env.WEB_ORIGINS_ADMIN,
        staff: env.WEB_ORIGINS_STAFF,
      } satisfies Record<WebApp, readonly string[]>),
      rateLimitPerMinute: env.RATE_LIMIT_PER_MINUTE,
    });
    this.auth = Object.freeze({
      jwt: Object.freeze({
        /** Changing it invalidates access tokens signed with the previous secret. */
        secret: env.JWT_SECRET,
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
      }),
      google: Object.freeze({
        /** OAuth client of the web's Google button; the audience of its ID tokens. */
        clientId: env.GOOGLE_CLIENT_ID,
      }),
      otp: Object.freeze({
        /** Changing it invalidates active OTP codes in Redis. */
        secret: env.AUTH_OTP_SECRET,
      }),
    });
    this.notification = Object.freeze({
      baseUrl: env.NOTIFICATION_URL,
      timeoutMs: env.NOTIFICATION_TIMEOUT_MS,
      servicePrivateKey: env.SERVICE_PRIVATE_KEY,
    });
    this.tmdb = Object.freeze({
      /** Sent only to api.themoviedb.org; never returned or logged. */
      accessToken: env.TMDB_ACCESS_TOKEN,
      timeoutMs: env.TMDB_TIMEOUT_MS,
    });
  }

  /** The web a request came from; requests without a known Origin belong to the user web. */
  webOf(origin: string | undefined): WebApp {
    return (
      WEB_APPS.find((web) => origin !== undefined && this.app.webOrigins[web].includes(origin)) ??
      'user'
    );
  }
}

export type AppConfig = ConfigService['app'];
export type AuthConfig = ConfigService['auth'];
export type JwtConfig = AuthConfig['jwt'];
export type OtpConfig = AuthConfig['otp'];
export type NotificationConfig = ConfigService['notification'];
export type TmdbConfig = ConfigService['tmdb'];
