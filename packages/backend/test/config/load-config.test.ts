import { IsIn, IsString } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { BooleanEnv, IntEnv, OriginListEnv, parseEnv, UrlEnv } from '../../src/index.js';

class Env {
  @IntEnv(1, 65535)
  PORT = 3000;

  @BooleanEnv()
  QR_ENABLED = false;

  @OriginListEnv()
  ORIGINS: string[] = [];

  @UrlEnv('redis', 'rediss')
  REDIS_URL!: string;

  @IsString()
  @IsIn(['local-secret'])
  SECRET = 'local-secret';
}

const valid = { REDIS_URL: 'redis://localhost:6379' };

describe('parseEnv', () => {
  it('keeps defaults for unset and empty variables', () => {
    expect(parseEnv(Env, { ...valid, PORT: '' })).toMatchObject({ PORT: 3000, QR_ENABLED: false });
  });

  it('converts text to numbers, booleans and lists', () => {
    const env = parseEnv(Env, {
      ...valid,
      PORT: '8080',
      QR_ENABLED: 'ON',
      ORIGINS: 'http://localhost:3000, https://cva.test',
    });
    expect(env).toMatchObject({
      PORT: 8080,
      QR_ENABLED: true,
      ORIGINS: ['http://localhost:3000', 'https://cva.test'],
    });
  });

  it.each([
    ['PORT', '0'],
    ['PORT', '65536'],
    ['PORT', '80a'],
    ['PORT', '1.5'],
    ['QR_ENABLED', 'maybe'],
    ['ORIGINS', 'http://localhost:3000/path'],
    ['REDIS_URL', 'http://localhost:6379'],
  ])('refuses %s=%s', (name, value) => {
    expect(() => parseEnv(Env, { ...valid, [name]: value })).toThrow(`- ${name}:`);
  });

  it('names every wrong variable without printing its value', () => {
    const parse = () => parseEnv(Env, { SECRET: 'leaked-value', PORT: 'x' });
    expect(parse).toThrow(/PORT[^]*REDIS_URL[^]*SECRET/);
    expect(parse).not.toThrow(/leaked-value/);
  });
});
