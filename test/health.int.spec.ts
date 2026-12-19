import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { setTimeout } from 'node:timers/promises';
import { Client } from 'pg';
import { afterEach, beforeEach, describe, expect, inject, it } from 'vitest';
import { HealthService } from '../src/health/health.service.js';
import { createTestApp } from './support/app.js';

describe('health checks', () => {
  let app: NestFastifyApplication;

  beforeEach(async () => {
    app = await createTestApp();
  });

  afterEach(async () => {
    await app.close();
  });

  it('reports the service as live without a token', async () => {
    const response = await app.inject({ method: 'GET', url: '/health/live' });

    expect(response.statusCode).toBe(200);
  });

  it('reports the service as ready when the database answers', async () => {
    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(200);
  });

  it('reports the service as not ready once shutdown has begun', async () => {
    // Nest calls this hook on SIGTERM, before Fastify stops accepting
    // requests. Calling it directly checks our readiness flip, not the 503
    // Fastify itself returns while closing.
    await app.get(HealthService).beforeApplicationShutdown();

    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(503);
  });

  it('keeps serving for the drain delay after readiness turns 503', async () => {
    const drainDelayMs = 300;
    const draining = await createTestApp({
      SHUTDOWN_DRAIN_DELAY_MS: String(drainDelayMs),
    });
    try {
      const startedAt = performance.now();
      const shutdown = draining.get(HealthService).beforeApplicationShutdown();

      const ready = await draining.inject({
        method: 'GET',
        url: '/health/ready',
      });
      const live = await draining.inject({
        method: 'GET',
        url: '/health/live',
      });
      await shutdown;

      expect(ready.statusCode).toBe(503);
      expect(live.statusCode).toBe(200);
      expect(performance.now() - startedAt).toBeGreaterThanOrEqual(
        drainDelayMs - 10,
      );
    } finally {
      await draining.close();
    }
  });

  it('stays up when the database drops its connections', async () => {
    // Leaves an idle connection in the pool.
    await app.inject({ method: 'GET', url: '/health/ready' });

    // What a database restart or failover does to every open connection.
    const admin = new Client({ connectionString: inject('databaseUrl') });
    await admin.connect();
    await admin.query(
      'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND datname = current_database()',
    );
    await admin.end();
    await setTimeout(100);

    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(200);
  });
});
