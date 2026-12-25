import { Module } from '@nestjs/common';
import {
  importServicePublicKey,
  IntervalJobs,
  SERVICE_TOKEN_OPTIONS,
  type ServiceTokenOptions,
} from '@repo/backend';
import { SERVICE_NAME } from '#/config/constants.js';
import { Env } from '#/config/env.js';
import { MailModule } from '#/mail/mail.module.js';
import { EmailsController } from './emails.controller.js';
import { EmailsRepository } from './emails.repository.js';
import { EmailsService } from './emails.service.js';
import { RetryOutboxJob } from './retry-outbox.job.js';

@Module({
  imports: [MailModule],
  controllers: [EmailsController],
  providers: [
    EmailsRepository,
    EmailsService,
    IntervalJobs,
    RetryOutboxJob,
    {
      provide: SERVICE_TOKEN_OPTIONS,
      inject: [Env],
      useFactory: (env: Env): ServiceTokenOptions => ({
        audience: SERVICE_NAME,
        trustedKeys: { api: importServicePublicKey(env.API_SERVICE_PUBLIC_KEY) },
      }),
    },
  ],
})
export class EmailsModule {}
