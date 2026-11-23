import { createServer } from 'node:http';
import { env } from '@/config/env';
import { connectDb, disconnectDb } from '@/config/db';
import { logger } from '@/config/logger';
import { closeRedis, probeRedis } from '@/config/redis';
import { flushRequestLogs } from '@/core/logging/requestLogger';
import { recordSystemError } from '@/core/logging/systemErrors.service';
import { startWorkers, stopWorkers } from '@/core/jobs/workers';
import { startRuntime, stopRuntime } from '@/runtime';
import { createApp } from './app';

/** Boot order: env → db → redis → http → socket → jobs (02_ARCHITECTURE.md §2). */
async function main(): Promise<void> {
  await connectDb();
  await probeRedis();
  const app = createApp();
  const server = createServer(app);
  await startRuntime(server);
  // One Railway service runs everything: without this, queued jobs (emails, reminders) sit in
  // Redis with nobody consuming them. Set RUN_WORKERS_IN_PROCESS=false only when a separate
  // `npm run worker` service is deployed.
  if (env.RUN_WORKERS_IN_PROCESS) await startWorkers();
  server.listen(env.PORT, () => {
    logger.info(`${env.APP_NAME} API listening on ${env.API_PUBLIC_URL} (docs: /api/docs)`);
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'shutting down');
    server.close();
    await stopWorkers();
    await stopRuntime();
    await flushRequestLogs();
    await closeRedis();
    await disconnectDb();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    logger.error({ err: reason }, 'unhandled rejection');
    void recordSystemError({ error: reason, source: 'http', route: 'unhandledRejection' });
  });
}

main().catch((err) => {
  // The reason goes in the message too: hosted log viewers often show only `msg`.
  logger.fatal({ err }, `failed to start: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
