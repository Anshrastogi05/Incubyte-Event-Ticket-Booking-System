import { createApp } from './app';
import { env } from './config/env';
import { closeDb } from './db';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.info(`Event Ticket Booking API running on port ${env.PORT} (${env.NODE_ENV})`);
});

async function shutdown(signal: string): Promise<void> {
  console.info(`Received ${signal}. Shutting down gracefully...`);
  server.close(async () => {
    await closeDb();
    process.exit(0);
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
