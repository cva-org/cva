import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  AppExceptionFilter,
  AppLogger,
  bodyParserErrorHandler,
  createHttpLogger,
  createRateLimit,
  RequestValidationPipe,
} from '@repo/backend';
import helmet from 'helmet';
import { API_PREFIX } from './config/constants.js';
import { Env } from './config/env.js';

/** HTTP setup shared by `main.ts` and the tests. Create the app with `bodyParser: false`. */
export function setupApp(app: NestExpressApplication): void {
  const env = app.get(Env);
  const logger = app.get(AppLogger);

  app.useLogger(logger);
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(createHttpLogger(logger.pino));
  app.use(helmet());
  app.useBodyParser('json', { limit: '100kb' });
  app.use(bodyParserErrorHandler);
  app.setGlobalPrefix(API_PREFIX, { exclude: ['health'] });
  app.use(API_PREFIX, createRateLimit({ limit: env.RATE_LIMIT_PER_MINUTE }));
  app.useGlobalPipes(new RequestValidationPipe());
  app.useGlobalFilters(new AppExceptionFilter());
}
