import type { NestFastifyApplication } from '@nestjs/platform-fastify';

/**
 * `GET /api/v1/products`. `authorization` is the raw header value; leave it
 * out to send no credentials.
 */
export function getCatalog(
  app: NestFastifyApplication,
  authorization?: string,
) {
  return app.inject({
    method: 'GET',
    url: '/api/v1/products',
    headers: authorization === undefined ? {} : { authorization },
  });
}
