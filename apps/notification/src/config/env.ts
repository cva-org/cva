import {
  BooleanEnv,
  IntEnv,
  LOG_LEVELS,
  type LogLevel,
  NODE_ENVS,
  type NodeEnv,
  parseEnv,
  ServicePublicKeyEnv,
  UrlEnv,
} from '@repo/backend';
import { IsIn, IsOptional, IsString } from 'class-validator';

export class Env {
  @IsIn(NODE_ENVS)
  readonly NODE_ENV: NodeEnv = 'development';

  @IntEnv(1, 65535)
  readonly PORT: number = 3002;

  @IsIn(LOG_LEVELS)
  readonly LOG_LEVEL: LogLevel = 'info';

  @UrlEnv('postgres', 'postgresql')
  readonly DATABASE_URL!: string;

  @IntEnv(1)
  readonly DB_STATEMENT_TIMEOUT_MS: number = 5000;

  @IntEnv(0)
  readonly TRUST_PROXY: number = 0;

  @IsString()
  readonly SMTP_HOST: string = 'localhost';

  @IntEnv(1, 65535)
  readonly SMTP_PORT: number = 1025;

  @BooleanEnv()
  readonly SMTP_SECURE: boolean = false;

  @IsOptional()
  @IsString()
  readonly SMTP_USER?: string;

  @IsOptional()
  @IsString()
  readonly SMTP_PASSWORD?: string;

  @IsString()
  readonly MAIL_FROM: string = 'Cinema <no-reply@cinema.local>';

  @IntEnv(1)
  readonly RATE_LIMIT_PER_MINUTE: number = 300;

  @BooleanEnv()
  readonly JOBS_ENABLED: boolean = true;

  @ServicePublicKeyEnv()
  readonly API_SERVICE_PUBLIC_KEY!: string;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return parseEnv(Env, source);
}
