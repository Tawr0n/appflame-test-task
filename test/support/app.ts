import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { JSONWebKeySet } from 'jose';
import { inject } from 'vitest';
import { createApp } from '../../src/create-app.js';
import { TEST_AUDIENCE, TEST_ISSUER, testJwks } from './tokens.js';

/**
 * Boots the real app in-process against the Testcontainers database.
 * `overrides` replace individual environment variables; `jwks` replaces the
 * run's test key set.
 */
export async function createTestApp(
  overrides: Record<string, string> = {},
  { jwks = testJwks() }: { jwks?: JSONWebKeySet } = {},
): Promise<NestFastifyApplication> {
  const app = await createApp(
    {
      DATABASE_URL: inject('databaseUrl'),
      LOG_LEVEL: 'silent',
      // Each test closes its app; a drain pause would only slow the suite.
      SHUTDOWN_DRAIN_DELAY_MS: '0',
      // Never read: the key set comes through DI instead.
      AUTH_JWKS_FILE: '/dev/null',
      AUTH_ISSUER: TEST_ISSUER,
      AUTH_AUDIENCE: TEST_AUDIENCE,
      ...overrides,
    },
    { jwks },
  );
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}
