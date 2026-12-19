import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './support/app.js';

describe('Problem Details errors', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers an unknown route with 404 Problem Details', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/no-such-route',
    });

    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toMatch(
      /^application\/problem\+json/,
    );
    expect(response.json()).toEqual({
      type: 'https://orders.example/problems/not-found',
      title: 'Not Found',
      status: 404,
      detail: 'Cannot GET /api/v1/no-such-route',
      instance: '/api/v1/no-such-route',
    });
  });

  it('answers a malformed JSON body with 400 Problem Details', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/health/live',
      headers: { 'content-type': 'application/json' },
      payload: '{bad json',
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toMatch(
      /^application\/problem\+json/,
    );
    expect(response.json()).toMatchObject({
      type: 'https://orders.example/problems/bad-request',
      title: 'Bad Request',
      status: 400,
      instance: '/health/live',
    });
  });
});
