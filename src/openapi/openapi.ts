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

/** `@nestjs/swagger` does not export this type, so it is derived. */
type StandardSchemaConverter = NonNullable<
  NonNullable<
    Parameters<typeof SwaggerModule.createDocument>[2]
  >['standardSchemaConverter']
>;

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
    .setDescription(
      [
        'Customers place Orders from the Catalog; Staff move them through `pending` → `paid` → `shipped` → `delivered`. An Order can be `cancelled` before it ships.',
        '',
        'Every route needs a bearer token: click **Authorize** and paste the token without `Bearer `. Each operation says who may call it.',
      ].join('\n'),
    )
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
  const document = SwaggerModule.createDocument(app, config, {
    standardSchemaConverter: openResponseObjects,
  });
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
    schemas[name] = toOpenResponseSchema(schema) as SchemaObject;
  }
}

/**
 * Converts response schemas with every plain `z.object` left open, so an
 * additive change (a new field) breaks no client that validates against the
 * document (ADR 0009). Zod's `output` mode would close each one with
 * `additionalProperties: false`. `z.strictObject` stays closed and
 * `z.looseObject` keeps its `{}`. Request schemas (`input`) keep the default
 * conversion: request bodies are `z.strictObject` and stay closed.
 */
export const openResponseObjects: StandardSchemaConverter = (
  schema,
  { schemaType },
) => {
  if (schemaType !== 'output' || !(schema instanceof z.ZodType)) {
    return undefined;
  }
  const { definitions, ...converted } = toOpenResponseSchema(schema);
  // Swagger moves shared schemas into `components` and rewrites their refs.
  return { schema: converted, components: definitions ?? undefined };
};

/**
 * A response schema in the OpenAPI 3.0 dialect, with every plain `z.object`
 * open. Also used for the Problem Details schemas, which are registered by
 * hand rather than through `openResponseObjects`.
 */
function toOpenResponseSchema(schema: z.ZodType) {
  return z.toJSONSchema(schema, {
    target: 'openapi-3.0',
    io: 'output',
    override: ({ zodSchema, jsonSchema }) => {
      const def = zodSchema._zod.def;
      // A plain `z.object` has no catchall; strict and loose ones do.
      if (def.type === 'object' && def.catchall === undefined) {
        delete jsonSchema.additionalProperties;
      }
    },
  });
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
