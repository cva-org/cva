import { type BeforeApplicationShutdown, Injectable } from '@nestjs/common';
import { AppLogger } from '../logger/app-logger.js';

export type JobDefinition = {
  name: string;
  intervalMs: number;
  run: () => Promise<void>;
};

/** Runs jobs on an interval, skips a tick while the last run is active, and waits on shutdown. */
@Injectable()
export class IntervalJobs implements BeforeApplicationShutdown {
  private stopped = false;
  private readonly timers = new Map<string, ReturnType<typeof setInterval>>();
  private readonly inFlight = new Map<string, Promise<void>>();

  constructor(private readonly logger: AppLogger) {}

  register(job: JobDefinition): void {
    if (this.timers.has(job.name)) throw new Error(`Job already registered: ${job.name}`);
    const timer = setInterval(() => {
      if (this.stopped || this.inFlight.has(job.name)) return;
      this.inFlight.set(job.name, this.execute(job));
    }, job.intervalMs);
    timer.unref();
    this.timers.set(job.name, timer);
  }

  async stop(): Promise<void> {
    this.stopped = true;
    for (const timer of this.timers.values()) clearInterval(timer);
    await Promise.allSettled(this.inFlight.values());
  }

  beforeApplicationShutdown(): Promise<void> {
    return this.stop();
  }

  private async execute(job: JobDefinition): Promise<void> {
    try {
      // Deferred, so a job that throws at once is already in `inFlight` when `finally` runs.
      await Promise.resolve().then(() => job.run());
    } catch (err) {
      this.logger.error({ err, job: job.name }, 'background job failed');
    } finally {
      this.inFlight.delete(job.name);
    }
  }
}
