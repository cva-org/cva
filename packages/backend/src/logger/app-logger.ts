import { Injectable, type LoggerService } from '@nestjs/common';
import type { Logger } from 'pino';

/** Nest logger on top of pino. Inject it to log; `pino` gives the raw logger for objects. */
@Injectable()
export class AppLogger implements LoggerService {
  constructor(readonly pino: Logger) {}

  log(message: unknown, ...params: unknown[]) {
    this.write('info', message, params);
  }

  error(message: unknown, ...params: unknown[]) {
    this.write('error', message, params);
  }

  warn(message: unknown, ...params: unknown[]) {
    this.write('warn', message, params);
  }

  debug(message: unknown, ...params: unknown[]) {
    this.write('debug', message, params);
  }

  verbose(message: unknown, ...params: unknown[]) {
    this.write('trace', message, params);
  }

  fatal(message: unknown, ...params: unknown[]) {
    this.write('fatal', message, params);
  }

  /** `(fields, error?, message?)`, or Nest's `(message, error or stack?, context?)`. */
  private write(
    level: 'info' | 'error' | 'warn' | 'debug' | 'trace' | 'fatal',
    message: unknown,
    params: unknown[],
  ) {
    if (message instanceof Error) {
      this.pino[level]({ err: message }, message.message);
      return;
    }
    const err = params.find((param) => param instanceof Error);
    if (typeof message === 'object' && message !== null) {
      const text = params.find((param) => typeof param === 'string');
      this.pino[level](err ? { ...message, err } : message, text);
      return;
    }
    const rest = params.filter((param) => param !== err);
    const context = rest.at(-1);
    const stack = rest.length > 1 ? rest[0] : undefined;
    this.pino[level](
      { context, ...(stack ? { stack } : {}), ...(err ? { err } : {}) },
      String(message),
    );
  }
}
