import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './support/app.js';

describe('OpenAPI document', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({ OPENAPI_DOCS: 'true' });
  });

  afterAll(async () => {
    await app.close();
  });

  it('is served as OpenAPI 3.0 without a token', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/openapi.json',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json<OpenApiDocument>().openapi).toMatch(/^3\.0\./);
  });

  it('describes the Catalog behind a bearer token', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/openapi.json',
    });
    const document = response.json<OpenApiDocument>();

    const listProducts = document.paths['/api/v1/products']?.get;

    expect(document.components.securitySchemes).toMatchObject({
      bearer: { type: 'http', scheme: 'bearer' },
    });
    expect(listProducts?.security ?? document.security).toEqual([
      { bearer: [] },
    ]);
    expect(
      listProducts?.responses['200']?.content['application/json']?.schema,
    ).toMatchObject({
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            required: ['id', 'name', 'price'],
          },
        },
      },
    });
    expect(
      listProducts?.responses['401']?.content['application/problem+json']
        ?.schema,
    ).toEqual({ $ref: '#/components/schemas/ProblemDetails' });
    expect(document.components.schemas?.ProblemDetails).toMatchObject({
      type: 'object',
      required: ['type', 'title', 'status', 'detail', 'instance'],
    });
  });

  it('leaves response objects open, so additive changes do not break clients', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/openapi.json',
    });
    const document = response.json<OpenApiDocument>();

    const listProducts = document.paths['/api/v1/products']?.get;

    expect(JSON.stringify(listProducts?.responses['200'])).not.toContain(
      '"additionalProperties":false',
    );
  });
});

describe('OpenAPI document with OPENAPI_DOCS unset', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each(['/api/openapi.json', '/api/docs'])(
    'does not serve %s',
    async (url) => {
      const response = await app.inject({ method: 'GET', url });

      expect(response.statusCode).toBe(404);
    },
  );
});

/** The parts of an OpenAPI 3.0 document these tests read. */
interface OpenApiDocument {
  openapi: string;
  security?: Record<string, string[]>[];
  paths: Record<string, Record<string, Operation | undefined> | undefined>;
  components: {
    securitySchemes?: Record<string, unknown>;
    schemas?: Record<string, unknown>;
  };
}

interface Operation {
  security?: Record<string, string[]>[];
  responses: Record<
    string,
    { content: Record<string, { schema: unknown } | undefined> } | undefined
  >;
}
