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

    const responses = Object.values(document.paths).flatMap((pathItem) =>
      Object.values(pathItem ?? {}).map((operation) => operation?.responses),
    );

    expect(JSON.stringify(responses)).not.toContain(
      '"additionalProperties":false',
    );
    expect(JSON.stringify(document.components.schemas)).not.toContain(
      '"additionalProperties":false',
    );
  });
});

describe('OpenAPI document for Orders', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp({ OPENAPI_DOCS: 'true' });
  });

  afterAll(async () => {
    await app.close();
  });

  it('describes placing an Order and reading it back', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/openapi.json',
    });
    const document = response.json<OpenApiDocument>();

    const placeOrder = document.paths['/api/v1/orders']?.post;
    const getOrder = document.paths['/api/v1/orders/{id}']?.get;

    expect(
      placeOrder?.requestBody?.content['application/json']?.schema,
    ).toMatchObject({
      type: 'object',
      required: ['items'],
      additionalProperties: false,
      properties: { items: { type: 'array', minItems: 1, maxItems: 50 } },
    });
    expect(placeOrder?.responses['201']).toMatchObject({
      headers: { Location: { schema: { type: 'string' } } },
      content: {
        'application/json': {
          schema: {
            type: 'object',
            required: [
              'id',
              'customerId',
              'status',
              'items',
              'total',
              'createdAt',
              'updatedAt',
              'paidAt',
              'shippedAt',
              'deliveredAt',
              'cancelledAt',
              'cancelledBy',
            ],
          },
        },
      },
    });
    expect(getOrder?.parameters).toMatchObject([
      { name: 'id', in: 'path', schema: { format: 'uuid' } },
    ]);
    expect(
      getOrder?.responses['200']?.content['application/json']?.schema,
    ).toMatchObject({ type: 'object' });
  });
});

describe('OpenAPI document for Order errors', () => {
  let app: NestFastifyApplication;
  let document: OpenApiDocument;

  beforeAll(async () => {
    app = await createTestApp({ OPENAPI_DOCS: 'true' });
    const response = await app.inject({
      method: 'GET',
      url: '/api/openapi.json',
    });
    document = response.json<OpenApiDocument>();
  });

  afterAll(async () => {
    await app.close();
  });

  /** The `application/problem+json` schema of one documented response. */
  function problemSchema(path: string, method: string, status: string) {
    return document.paths[path]?.[method]?.responses[status]?.content[
      'application/problem+json'
    ]?.schema;
  }

  const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

  it.each([
    ['post', '400', ref('ProblemDetails')],
    ['post', '403', ref('ProblemDetails')],
    ['post', '415', ref('ProblemDetails')],
    [
      'post',
      '422',
      { oneOf: [ref('BodyValidationProblem'), ref('UnknownProductsProblem')] },
    ],
  ])(
    'describes %s /api/v1/orders %s as Problem Details',
    (method, status, schema) => {
      expect(problemSchema('/api/v1/orders', method, status)).toEqual(schema);
    },
  );

  it.each([
    ['400', ref('ParameterValidationProblem')],
    ['404', ref('ProblemDetails')],
  ])(
    'describes get /api/v1/orders/{id} %s as Problem Details',
    (status, schema) => {
      expect(problemSchema('/api/v1/orders/{id}', 'get', status)).toEqual(
        schema,
      );
    },
  );

  it('defines the extension members of each problem', () => {
    expect(document.components.schemas).toMatchObject({
      BodyValidationProblem: {
        required: ['type', 'title', 'status', 'detail', 'instance', 'errors'],
        properties: {
          errors: {
            type: 'array',
            items: { required: ['pointer', 'detail'] },
          },
        },
      },
      ParameterValidationProblem: {
        properties: {
          errors: {
            type: 'array',
            items: { required: ['parameter', 'detail'] },
          },
        },
      },
      UnknownProductsProblem: {
        properties: {
          unknownProductIds: { type: 'array', items: { type: 'string' } },
        },
      },
    });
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
  parameters?: unknown[];
  requestBody?: { content: Record<string, { schema: unknown } | undefined> };
  responses: Record<
    string,
    | {
        headers?: Record<string, unknown>;
        content: Record<string, { schema: unknown } | undefined>;
      }
    | undefined
  >;
}
