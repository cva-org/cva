import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { IntervalJobs } from '@repo/backend';
import { Env } from '#/config/env.js';
import { RETRY_INTERVAL_MS } from './emails.policy.js';
import { EmailsService } from './emails.service.js';

@Injectable()
export class RetryOutboxJob implements OnApplicationBootstrap {
  readonly name = 'retry-outbox';
  readonly intervalMs = RETRY_INTERVAL_MS;

  constructor(
    private readonly emails: EmailsService,
    private readonly jobs: IntervalJobs,
    private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.JOBS_ENABLED && this.env.NODE_ENV !== 'test') this.jobs.register(this);
  }

  async run(): Promise<void> {
    await this.emails.retryDue();
  }
}
