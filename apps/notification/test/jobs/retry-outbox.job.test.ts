import type { IntervalJobs, JobDefinition } from '@repo/backend';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '#/config/env.js';
import { RETRY_INTERVAL_MS } from '#/modules/emails/emails.policy.js';
import type { EmailsService } from '#/modules/emails/emails.service.js';
import { RetryOutboxJob } from '#/modules/emails/retry-outbox.job.js';
import { testEnv } from '../helpers.js';

function setup(env: Env) {
  const retryDue = vi.fn(async () => 2);
  const register = vi.fn<(job: JobDefinition) => void>();
  const job = new RetryOutboxJob(
    { retryDue } as unknown as EmailsService,
    { register } as unknown as IntervalJobs,
    env,
  );
  job.onApplicationBootstrap();
  return { retryDue, register };
}

describe('RetryOutboxJob', () => {
  it('registers a job that runs EmailsService.retryDue every 30 seconds', async () => {
    const { retryDue, register } = setup({ ...testEnv(), NODE_ENV: 'production' });
    const job = register.mock.calls[0]![0];

    expect(job).toMatchObject({ name: 'retry-outbox', intervalMs: RETRY_INTERVAL_MS });
    expect(RETRY_INTERVAL_MS).toBe(30_000);
    await job.run();
    expect(retryDue).toHaveBeenCalledTimes(1);
  });

  it('stays off in tests and when JOBS_ENABLED is false', () => {
    expect(setup(testEnv()).register).not.toHaveBeenCalled();
    const off = testEnv({ NODE_ENV: 'production', JOBS_ENABLED: 'false' });
    expect(setup(off).register).not.toHaveBeenCalled();
  });
});
