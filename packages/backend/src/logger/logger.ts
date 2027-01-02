import { REQUEST_ID_HEADER } from '@repo/contracts';
import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pino, type Logger, type LoggerOptions, type SerializedRequest } from 'pino';
import { pinoHttp } from 'pino-http';
import type { NodeEnv } from '../config/node-env.js';

const REQUEST_ID_PATTERN = /^[\w-]{1,128}$/;

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

type LoggerEnv = {
  LOG_LEVEL: LogLevel;
  NODE_ENV: NodeEnv;
};

const SECRET_FIELDS = [
  'password',
  'currentPassword',
  'newPassword',
  'otp',
  'token',
  'accessToken',
  'refreshToken',
  'accountNumber',
];

export function createLogger(env: LoggerEnv, service: string): Logger {
  return pino(loggerOptions(env, service));
}

export function loggerOptions(env: LoggerEnv, service: string): LoggerOptions {
  return {
    level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
    base: { service },
    redact: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-api-key"]',
      // URLs whose query can hold a token.
      'req.headers.referer',
      'res.headers.location',
      'res.headers["set-cookie"]',
      // Pino wildcards match one level, so secrets nested deeper than this are not covered.
      ...SECRET_FIELDS.flatMap((field) => [field, `*.${field}`, `*.*.${field}`]),
    ],
    transport:
      env.NODE_ENV === 'development'
        ? { target: 'pino-pretty', options: { singleLine: true } }
        : undefined,
  };
}

function requestId(req: IncomingMessage, res: ServerResponse): string {
  const incoming = req.headers[REQUEST_ID_HEADER];
  const id =
    typeof incoming === 'string' && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID();
  res.setHeader(REQUEST_ID_HEADER, id);
  return id;
}

export function createHttpLogger(logger: Logger) {
  return pinoHttp({
    logger,
    genReqId: requestId,
    // The query can hold tokens and personal data.
    serializers: {
      req: (req: SerializedRequest) => ({ ...req, url: req.url?.split('?')[0], query: undefined }),
    },
    customLogLevel: (_req, res, err) => {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
    autoLogging: { ignore: (req) => req.url === '/health' },
  });
}
