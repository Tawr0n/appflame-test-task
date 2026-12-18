import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
    app.get(HealthService).beforeApplicationShutdown();

    const response = await app.inject({ method: 'GET', url: '/health/ready' });

    expect(response.statusCode).toBe(503);
  });
});
