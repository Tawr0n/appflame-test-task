import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inject } from 'vitest';
import { createApp } from '../../src/create-app.js';

/**
 * Boots the real app in-process against the Testcontainers database.
 * `overrides` replace individual environment variables.
 */
export async function createTestApp(
  overrides: Record<string, string> = {},
): Promise<NestFastifyApplication> {
  const app = await createApp({
    DATABASE_URL: inject('databaseUrl'),
    LOG_LEVEL: 'silent',
    // Each test closes its app; a drain pause would only slow the suite.
    SHUTDOWN_DRAIN_DELAY_MS: '0',
    ...overrides,
  });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
