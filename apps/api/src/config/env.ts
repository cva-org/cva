import {
  BooleanEnv,
  IntEnv,
  LOG_LEVELS,
  type LogLevel,
  NODE_ENVS,
  type NodeEnv,
  OriginListEnv,
  parseEnv,
  ServicePrivateKeyEnv,
  UrlEnv,
} from '@repo/backend';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class Env {
  @IsIn(NODE_ENVS)
  NODE_ENV: NodeEnv = 'development';

  @UrlEnv('postgres', 'postgresql')
  DATABASE_URL!: string;

  @IntEnv(1)
  DB_STATEMENT_TIMEOUT_MS = 5000;

  @BooleanEnv()
  JOBS_ENABLED = true;

  @IntEnv(1, 65535)
  PORT = 3000;

  @IsIn(LOG_LEVELS)
  LOG_LEVEL: LogLevel = 'info';

  @UrlEnv('redis', 'rediss')
  REDIS_URL!: string;

  @OriginListEnv()
  CORS_ORIGINS: string[] = [
    'http://localhost:4000',
    'http://localhost:4001',
    'http://localhost:4002',
  ];

  // Origins of each web: they pick the refresh cookie name, so one browser can hold three sessions.
  @OriginListEnv()
  WEB_ORIGINS_USER: string[] = ['http://localhost:4000'];

  @OriginListEnv()
  WEB_ORIGINS_ADMIN: string[] = ['http://localhost:4001'];

  @OriginListEnv()
  WEB_ORIGINS_STAFF: string[] = ['http://localhost:4002'];

  @IntEnv(0)
  TRUST_PROXY = 0;

  @IntEnv(1)
  RATE_LIMIT_PER_MINUTE = 300;

  @IsString()
  @MinLength(32, { message: 'JWT_SECRET must be at least 32 characters' })
  JWT_SECRET!: string;

  @IsString()
  @IsNotEmpty()
  JWT_ISSUER = 'cinema-api';

  @IsString()
  @IsNotEmpty()
  JWT_AUDIENCE = 'cinema-web';

  @IsString()
  @MinLength(32, { message: 'AUTH_OTP_SECRET must be at least 32 characters' })
  AUTH_OTP_SECRET!: string;

  @ServicePrivateKeyEnv()
  SERVICE_PRIVATE_KEY!: string;

  @UrlEnv('http', 'https')
  NOTIFICATION_URL = 'http://localhost:3002/api/v1';

  @IntEnv(1)
  NOTIFICATION_TIMEOUT_MS = 5000;

  /** Without it, POST /auth/google answers 503 and the rest of the API still runs. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  GOOGLE_CLIENT_ID?: string;

  /** TMDB API Read Access Token. Without it, the TMDB import routes answer 503. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  TMDB_ACCESS_TOKEN?: string;

  @IntEnv(1)
  TMDB_TIMEOUT_MS = 5000;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return parseEnv(Env, source);
}
