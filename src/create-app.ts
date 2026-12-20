import 'reflect-metadata';
import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import type { AuthModuleOptions } from './auth/auth.module.js';
import { parseEnv } from './config/env.js';
import { setupOpenApi } from './openapi/openapi.js';

/**
 * Builds the app without listening. `main.ts` and the tests share it, so
 * tests run the same wiring as production. `auth.jwks` replaces the key set
 * from `AUTH_JWKS_FILE`; only tests pass it.
 */
export async function createApp(
  source: Record<string, string | undefined>,
  auth: AuthModuleOptions = {},
): Promise<NestFastifyApplication> {
  const env = parseEnv(source);

  // Fastify's own logger writes the JSON request logs (with `reqId`);
  // Nest's logger stays plain text.
  const adapter = new FastifyAdapter({
    logger: {
      level: env.LOG_LEVEL,
      redact: ['req.headers.authorization'],
    },
  });

  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule.forRoot(env, auth),
    adapter,
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest declares its options type as a class; a plain object is the documented usage.
    {
      logger: env.LOG_LEVEL === 'silent' ? false : undefined,
      // A provider that throws at boot (say, a `dev-` key without
      // AUTH_DEV_KEYS) rejects this promise instead of `process.abort()`,
      // so callers see the error and the process still exits non-zero.
      abortOnError: false,
      // The API takes JSON only, so any other body is `415`. Nest would add
      // parsers for JSON and form bodies; Fastify's own JSON parser is
      // enough.
      bodyParser: false,
    },
  );
  // Fastify parses `text/plain` out of the box; drop it, so a text body is
  // `415` instead of a string that fails the schema with `422`.
  const fastify = app.getHttpAdapter().getInstance();
  fastify.removeContentTypeParser('text/plain');

  // Fastify's JSON parser answers `400` to an empty body. Clients often send
  // `Content-Type: application/json` on a body-less `POST` such as
  // `/orders/{id}/pay`, so an empty body means "no body" instead. A route
  // that needs a body then fails its schema with `422`.
  const parseJson = fastify.getDefaultJsonParser(
    fastify.initialConfig.onProtoPoisoning ?? 'error',
    fastify.initialConfig.onConstructorPoisoning ?? 'ignore',
  );
  fastify.removeContentTypeParser('application/json');
  fastify.addContentTypeParser(
    'application/json',
    { parseAs: 'string' },
    (request, body: string, done) => {
      if (body === '') {
        done(null, undefined);
        return;
      }
      void parseJson(request, body, done);
    },
  );

  // Routes are `/api/v1/...`. The health controller is version-neutral and
  // excluded from the prefix, so it stays at `/health/*`.
  app.setGlobalPrefix('api', { exclude: ['health/*path'] });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableShutdownHooks();
  if (env.OPENAPI_DOCS) {
    setupOpenApi(app);
  }

  return app;
}
