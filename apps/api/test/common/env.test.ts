import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ConfigService, loadEnv } from '#/config/index.js';

const key = generateKeyPairSync('ed25519').privateKey;
const required = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/cinema',
  REDIS_URL: 'redis://redis:6379',
  JWT_SECRET: 'j'.repeat(32),
  AUTH_OTP_SECRET: 'o'.repeat(32),
  SERVICE_PRIVATE_KEY: key.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
};

describe('loadEnv', () => {
  it('fills in the defaults and treats empty values as unset', () => {
    const env = loadEnv({ ...required, GOOGLE_CLIENT_ID: '', PORT: '' });
    expect(env).toMatchObject({ PORT: 3000, JOBS_ENABLED: true, TRUST_PROXY: 0 });
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(env.CORS_ORIGINS).toHaveLength(3);
  });

  it('names what is wrong without printing the value', () => {
    expect(() => loadEnv({ ...required, JWT_SECRET: 'short-secret' })).toThrow(/JWT_SECRET/);
    expect(() => loadEnv({ ...required, CORS_ORIGINS: 'localhost:4000/x' })).toThrow(/CORS/);
    expect(() => loadEnv({ ...required, PORT: '70000' })).toThrow(/PORT/);
  });

  it('picks the web of an origin', () => {
    const config = new ConfigService(loadEnv(required));
    expect(config.webOf('http://localhost:4001')).toBe('admin');
    expect(config.webOf('http://localhost:4002')).toBe('staff');
    expect(config.webOf('http://elsewhere')).toBe('user');
    expect(config.webOf(undefined)).toBe('user');
  });
});
