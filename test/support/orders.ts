import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { inject } from 'vitest';
import type { OrderStatus } from '../../src/orders/domain/order-status.js';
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

/**
 * `GET /api/v1/orders`. `query` is the raw query string, so a test can
 * repeat a parameter or send an empty or malformed one.
 */
export function listOrders(
  app: NestFastifyApplication,
  authorization: string,
  query = '',
) {
  return app.inject({
    method: 'GET',
    url: query === '' ? '/api/v1/orders' : `/api/v1/orders?${query}`,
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

/**
 * Sets an Order's status directly in the database. Test setup only: it
 * skips the lifecycle rules, so a listing test can hold Orders in any
 * status.
 */
export async function setOrderStatus(
  id: string,
  status: OrderStatus,
): Promise<void> {
  const client = new pg.Client({ connectionString: inject('databaseUrl') });
  await client.connect();
  try {
    await client.query('UPDATE orders SET status = $1 WHERE id = $2', [
      status,
      id,
    ]);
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
