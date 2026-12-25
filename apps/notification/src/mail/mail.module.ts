import { Module } from '@nestjs/common';
import { Env } from '#/config/env.js';
import { createMailer, Mailer } from './mailer.js';

@Module({
  providers: [{ provide: Mailer, inject: [Env], useFactory: (env: Env) => createMailer(env) }],
  exports: [Mailer],
})
export class MailModule {}
