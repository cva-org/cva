import { pino } from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppLogger, IntervalJobs } from '../../src/index.js';

describe('IntervalJobs', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('skips a tick while the last run is active, and waits for it on stop', async () => {
    const jobs = new IntervalJobs(new AppLogger(pino({ level: 'silent' })));
    let finish = () => {};
    const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    jobs.register({ name: 'retry', intervalMs: 100, run });

    await vi.advanceTimersByTimeAsync(350);
    expect(run).toHaveBeenCalledTimes(1);

    let stopped = false;
    const stopping = jobs.stop().then(() => (stopped = true));
    await vi.advanceTimersByTimeAsync(100);
    expect(stopped).toBe(false);
    finish();
    await stopping;
    expect(run).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['rejects', () => Promise.reject(new Error('down'))],
    [
      'throws at once',
      (): Promise<void> => {
        throw new Error('down');
      },
    ],
  ])('keeps running after a job that %s', async (_name, fail) => {
    const jobs = new IntervalJobs(new AppLogger(pino({ level: 'silent' })));
    const run = vi.fn(fail);
    jobs.register({ name: 'retry', intervalMs: 100, run });
    await vi.advanceTimersByTimeAsync(250);
    expect(run).toHaveBeenCalledTimes(2);
    await jobs.stop();
  });

  it('refuses a second job with the same name', () => {
    const jobs = new IntervalJobs(new AppLogger(pino({ level: 'silent' })));
    const job = { name: 'retry', intervalMs: 100, run: () => Promise.resolve() };
    jobs.register(job);
    expect(() => jobs.register(job)).toThrow('Job already registered: retry');
  });
});
