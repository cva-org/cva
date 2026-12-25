import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  AppLogger,
  bodyParserErrorHandler,
  createHttpLogger,
  createRateLimit,
} from '@repo/backend';
import { REQUEST_ID_HEADER } from '@repo/contracts';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { API_PREFIX, ConfigService } from '#/config/index.js';

const BODY_LIMIT = '100kb';

/** The app must be created with `bodyParser: false`: the parser is added here, in order. */
export function setupHttp(app: NestExpressApplication): void {
  const config = app.get(ConfigService);

  app.set('trust proxy', config.app.trustProxy);
  app.use(createHttpLogger(app.get(AppLogger).pino));
  app.use(helmet());
  app.enableCors({
    origin: [...config.app.corsOrigins],
    credentials: true,
    exposedHeaders: [REQUEST_ID_HEADER, 'Retry-After'],
  });
  // Counted before the body is decompressed and parsed, so rejected bodies use up the budget too.
  app.use(API_PREFIX, createRateLimit({ limit: config.app.rateLimitPerMinute }));
  app.use(compression());
  app.useBodyParser('json', { limit: BODY_LIMIT });
  app.use(bodyParserErrorHandler);
  app.use(cookieParser());

  app.setGlobalPrefix(API_PREFIX, { exclude: ['health'] });
}
