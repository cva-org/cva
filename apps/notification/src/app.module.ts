import { Module } from '@nestjs/common';
import { AppLogger, createLogger, LoggerModule } from '@repo/backend';
import { ConfigModule } from './config/config.module.js';
import { SERVICE_NAME } from './config/constants.js';
import { Env } from './config/env.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthController } from './health/health.controller.js';
import { EmailsModule } from './modules/emails/emails.module.js';

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({
      inject: [Env],
      create: (env) => new AppLogger(createLogger(env, SERVICE_NAME)),
    }),
    DatabaseModule,
    EmailsModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
