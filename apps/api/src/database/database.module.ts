import { Global, Module } from '@nestjs/common';
import { createPool } from '@repo/backend/database';
import { ConfigService } from '#/config/config.service.js';
import { DATABASE_POOL, DB_SCHEMA, Database } from './database.service.js';

@Global()
@Module({
  providers: [
    {
      provide: DATABASE_POOL,
      inject: [ConfigService],
      useFactory: ({ env }: ConfigService) =>
        createPool({
          url: env.DATABASE_URL,
          schema: DB_SCHEMA,
          statementTimeoutMs: env.DB_STATEMENT_TIMEOUT_MS,
        }),
    },
    Database,
  ],
  exports: [Database],
})
export class DatabaseModule {}
