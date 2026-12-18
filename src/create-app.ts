import 'reflect-metadata';
import { VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { parseEnv } from './config/env.js';

/**
 * Builds the app without listening. `main.ts` and the tests share it, so
 * tests run the same wiring as production.
 */
export async function createApp(
  source: Record<string, string | undefined>,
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
    AppModule.forRoot(env),
    adapter,
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Nest declares its options type as a class; a plain object is the documented usage.
    { logger: env.LOG_LEVEL === 'silent' ? false : undefined },
  );

  // Routes are `/api/v1/...`. The health controller is version-neutral and
  // excluded from the prefix, so it stays at `/health/*`.
  app.setGlobalPrefix('api', { exclude: ['health/live', 'health/ready'] });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableShutdownHooks();

  return app;
}
