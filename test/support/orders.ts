import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { inject } from 'vitest';
import type { OrderAction } from '../../src/orders/domain/transitions.js';

/** `POST /api/v1/orders` with a JSON body. */
export function placeOrder(
  app: NestFastifyApplication,
  authorization: string,
  body: unknown,
) {
  return app.inject({
    method: 'POST',
    url: '/api/v1/orders',
    headers: { authorization },
    payload: body as object,
  });
}

/** `GET /api/v1/orders/{id}`. */
export function getOrder(
  app: NestFastifyApplication,
  authorization: string,
  id: string,
) {
  return app.inject({
    method: 'GET',
    url: `/api/v1/orders/${id}`,
    headers: { authorization },
  });
}

/** Empties the Order tables, so each test starts with no Orders. */
export async function truncateOrders(): Promise<void> {
  const client = new pg.Client({ connectionString: inject('databaseUrl') });
  await client.connect();
  try {
    await client.query('TRUNCATE orders, order_items');
  } finally {
    await client.end();
  }
}

/** `POST /api/v1/orders/{id}/{action}`, with no body. */
export function actOnOrder(
  app: NestFastifyApplication,
  authorization: string,
  id: string,
  action: OrderAction,
) {
  return app.inject({
    method: 'POST',
    url: `/api/v1/orders/${id}/${action}`,
    headers: { authorization },
  });
}
