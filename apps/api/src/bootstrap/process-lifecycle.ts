import type { INestApplicationContext } from '@nestjs/common';
import type { AppLogger } from '@repo/backend';

const SHUTDOWN_TIMEOUT_MS = 10_000;

/** Fatal errors exit 1; SIGTERM and SIGINT stop gracefully within 10 seconds. */
export function handleProcessSignals(app: INestApplicationContext, { pino }: AppLogger): void {
  let exiting = false;
  const exit = (code: number) => {
    if (exiting) return;
    exiting = true;
    // Exit even if flushing the log hangs.
    setTimeout(() => process.exit(code), 1000).unref();
    pino.flush(() => process.exit(code));
  };
  const fail = (message: string, err?: unknown) => {
    pino.fatal({ err }, message);
    exit(1);
  };

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    setTimeout(() => fail('shutdown timed out'), SHUTDOWN_TIMEOUT_MS).unref();
    try {
      await app.close();
      exit(0);
    } catch (err) {
      fail('shutdown failed', err);
    }
  };

  process.on('unhandledRejection', (err) => fail('unhandled rejection', err));
  process.on('uncaughtException', (err) => fail('uncaught exception', err));
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGINT', () => void shutdown());
}
