import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  type OpenAPIObject,
  type PathItemObject,
  type SchemaObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { z } from 'zod';
import { PROBLEM_JSON_MEDIA_TYPE } from '../common/problem-details.js';
import { PROBLEM_SCHEMAS, problemSchemaRef } from './problem-responses.js';

const BEARER = 'bearer';

/** Every operation an OpenAPI 3.0 path item can hold. */
const HTTP_METHODS = [
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
] as const satisfies readonly (keyof PathItemObject)[];

/** Builds the OpenAPI 3.0 document from the app's controllers. */
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Orders service')
    // The contract's major version, the same as the `/api/v1` in the path.
    .setVersion('1')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'An ES256 identity token minted by the monolith.',
      },
      BEARER,
    )
    // Deny by default, as the global AuthGuard does.
    .addSecurityRequirements(BEARER)
    .build();
  const document = SwaggerModule.createDocument(app, config);
  registerProblemSchemas(document);
  documentUnauthorized(document);
  return document;
}

/** Adds every Problem Details shape under `components.schemas`. */
function registerProblemSchemas(document: OpenAPIObject): void {
  document.components ??= {};
  const schemas = (document.components.schemas ??= {});
  for (const [name, schema] of Object.entries(PROBLEM_SCHEMAS)) {
    // Zod's JSON Schema type is wider than the OpenAPI one, but the
    // `openapi-3.0` target emits only what a 3.0 Schema Object allows.
    schemas[name] = z.toJSONSchema(schema, {
      target: 'openapi-3.0',
    }) as SchemaObject;
  }
}

/**
 * Adds the `401` every documented route can answer. The global
 * `AuthGuard` sends it, so it is added here once rather than with
 * `@ApiProblemResponse` on every route.
 */
function documentUnauthorized(document: OpenAPIObject): void {
  for (const pathItem of Object.values(document.paths)) {
    for (const method of HTTP_METHODS) {
      const operation = pathItem[method];
      if (operation === undefined) {
        continue;
      }
      operation.responses['401'] = {
        description: 'The bearer token is missing, invalid or expired.',
        headers: {
          'WWW-Authenticate': {
            description: 'An RFC 6750 Bearer challenge.',
            schema: { type: 'string' },
          },
        },
        content: {
          [PROBLEM_JSON_MEDIA_TYPE]: {
            schema: problemSchemaRef('ProblemDetails'),
          },
        },
      };
    }
  }
}

/**
 * Serves the document at `/api/docs` (UI) and `/api/openapi.json`. Swagger
 * registers these as plain Fastify routes, so Nest's global guards never run
 * on them: they are public without `@Public()`.
 */
export function setupOpenApi(app: INestApplication): void {
  SwaggerModule.setup('api/docs', app, createOpenApiDocument(app), {
    jsonDocumentUrl: 'api/openapi.json',
    // JSON only: the default also serves the document at `/api/docs-yaml`.
    raw: ['json'],
  });
}
