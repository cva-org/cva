import { describe, expect, it } from 'vitest';
import { loadEnv } from '#/config/env.js';
import { apiPublicKey } from '../helpers.js';

const required = {
  DATABASE_URL: 'postgres://notification:notification@localhost:5432/cinema',
  API_SERVICE_PUBLIC_KEY: apiPublicKey,
};

describe('loadEnv', () => {
  it('applies the defaults', () => {
    expect(loadEnv(required)).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3002,
      LOG_LEVEL: 'info',
      SMTP_HOST: 'localhost',
      SMTP_PORT: 1025,
      SMTP_SECURE: false,
      RATE_LIMIT_PER_MINUTE: 300,
      DB_STATEMENT_TIMEOUT_MS: 5000,
      JOBS_ENABLED: true,
    });
  });

  it('converts numbers and booleans', () => {
    expect(
      loadEnv({ ...required, PORT: '4000', SMTP_SECURE: 'true', JOBS_ENABLED: 'false' }),
    ).toMatchObject({ PORT: 4000, SMTP_SECURE: true, JOBS_ENABLED: false });
  });

  it('names every invalid variable without printing values', () => {
    const load = () =>
      loadEnv({ DATABASE_URL: 'not-a-url', API_SERVICE_PUBLIC_KEY: 'secret-value', PORT: '0' });
    expect(load).toThrow(/PORT[\s\S]*DATABASE_URL[\s\S]*API_SERVICE_PUBLIC_KEY/);
    expect(load).not.toThrow(/secret-value/);
  });
});
