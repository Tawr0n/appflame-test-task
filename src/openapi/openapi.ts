import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { z } from 'zod';
import { problemDetailsSchema } from '../common/problem-details.js';

const BEARER = 'bearer';
const PROBLEM_DETAILS_REF = { $ref: '#/components/schemas/ProblemDetails' };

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
  documentUnauthorized(document);
  return document;
}

/**
 * Adds the `401` every documented route can answer. `@ApiResponse` would
 * label it `application/json`, but the filter sends
 * `application/problem+json`, so it is added here instead.
 */
function documentUnauthorized(document: OpenAPIObject): void {
  document.components ??= {};
  document.components.schemas ??= {};
  document.components.schemas.ProblemDetails = z.toJSONSchema(
    problemDetailsSchema,
    { target: 'openapi-3.0' },
  ) as Record<string, unknown>;

  for (const pathItem of Object.values(document.paths)) {
    for (const operation of [
      pathItem.get,
      pathItem.put,
      pathItem.post,
      pathItem.delete,
      pathItem.patch,
    ]) {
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
          'application/problem+json': { schema: PROBLEM_DETAILS_REF },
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
  });
}
