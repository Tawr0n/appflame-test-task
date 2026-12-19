import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Client } from 'pg';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
} from 'vitest';
import { Role } from '../src/auth/role.js';
import { createTestApp } from './support/app.js';
import { getOrder, placeOrder, truncateOrders } from './support/orders.js';
import { bearer, tokenFor } from './support/tokens.js';

const UUID_V7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

describe('Orders', () => {
  let app: NestFastifyApplication;
  let customer: string;
  let otherCustomer: string;
  let staff: string;

  beforeAll(async () => {
    app = await createTestApp();
    customer = bearer(await tokenFor({ sub: 'u-1', role: Role.Customer }));
    otherCustomer = bearer(await tokenFor({ sub: 'u-2', role: Role.Customer }));
    staff = bearer(await tokenFor({ sub: 's-1', role: Role.Staff }));
  });

  /** Places an Order with one Order Item as `customer`; returns its body. */
  async function placedOrder(): Promise<{ id: string }> {
    const response = await placeOrder(app, customer, {
      items: [{ productId: 'p-cappuccino', quantity: 1 }],
    });
    expect(response.statusCode).toBe(201);
    return response.json();
  }

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await truncateOrders();
  });

  describe('a Customer places an Order', () => {
    it('creates a Pending Order priced from the Catalog', async () => {
      const response = await placeOrder(app, customer, {
        items: [
          { productId: 'p-espresso', quantity: 2 },
          { productId: 'p-croissant', quantity: 3 },
        ],
      });

      expect(response.statusCode).toBe(201);
      const { id, createdAt, updatedAt, ...order } = response.json<{
        id: string;
        createdAt: string;
        updatedAt: string;
      }>();
      expect(id).toMatch(UUID_V7);
      expect(response.headers.location).toBe(`/api/v1/orders/${id}`);
      expect(createdAt).toMatch(ISO_UTC);
      expect(updatedAt).toBe(createdAt);
      expect(order).toEqual({
        customerId: 'u-1',
        status: 'pending',
        items: [
          {
            productId: 'p-espresso',
            productName: 'Espresso',
            quantity: 2,
            unitPrice: { amount: 6000, currency: 'UAH' },
            lineTotal: { amount: 12_000, currency: 'UAH' },
          },
          {
            productId: 'p-croissant',
            productName: 'Croissant',
            quantity: 3,
            unitPrice: { amount: 7000, currency: 'UAH' },
            lineTotal: { amount: 21_000, currency: 'UAH' },
          },
        ],
        total: { amount: 33_000, currency: 'UAH' },
        paidAt: null,
        shippedAt: null,
        deliveredAt: null,
        cancelledAt: null,
        cancelledBy: null,
      });
    });
  });

  describe('answers 422 with a pointer to each invalid value', () => {
    const espresso = { productId: 'p-espresso', quantity: 1 };
    // 51 distinct Product ids: the schema rejects the count before the
    // service looks any of them up.
    const fiftyOneItems = Array.from({ length: 51 }, (_, index) => ({
      productId: `p-${String(index)}`,
      quantity: 1,
    }));

    it.each([
      [
        'no Order Items',
        { items: [] },
        [
          {
            pointer: '/items',
            detail: 'Too small: expected array to have >=1 items',
          },
        ],
      ],
      [
        '51 Order Items',
        { items: fiftyOneItems },
        [
          {
            pointer: '/items',
            detail: 'Too big: expected array to have <=50 items',
          },
        ],
      ],
      [
        'a quantity of 0',
        { items: [{ productId: 'p-espresso', quantity: 0 }] },
        [
          {
            pointer: '/items/0/quantity',
            detail: 'Too small: expected number to be >=1',
          },
        ],
      ],
      [
        'a quantity of 100',
        { items: [{ productId: 'p-espresso', quantity: 100 }] },
        [
          {
            pointer: '/items/0/quantity',
            detail: 'Too big: expected number to be <=99',
          },
        ],
      ],
      [
        'a quantity that is not an integer',
        { items: [{ productId: 'p-espresso', quantity: 1.5 }] },
        [
          {
            pointer: '/items/0/quantity',
            detail: 'Invalid input: expected int, received number',
          },
        ],
      ],
      [
        'an empty productId',
        { items: [{ productId: '', quantity: 1 }] },
        [
          {
            pointer: '/items/0/productId',
            detail: 'Too small: expected string to have >=1 characters',
          },
        ],
      ],
      [
        'a productId longer than 64 characters',
        { items: [{ productId: 'p'.repeat(65), quantity: 1 }] },
        [
          {
            pointer: '/items/0/productId',
            detail: 'Too big: expected string to have <=64 characters',
          },
        ],
      ],
      [
        'a duplicate productId',
        {
          items: [
            espresso,
            { productId: 'p-croissant', quantity: 1 },
            { productId: 'p-espresso', quantity: 2 },
          ],
        },
        [
          {
            pointer: '/items/2/productId',
            detail: 'Duplicate productId: each Product may appear only once',
          },
        ],
      ],
      [
        'an unknown field on the Order',
        { items: [espresso], customerId: 'u-2' },
        [{ pointer: '/customerId', detail: 'Unrecognized key: "customerId"' }],
      ],
      [
        'an unknown field on an Order Item',
        { items: [{ ...espresso, unitPrice: 1 }] },
        [
          {
            pointer: '/items/0/unitPrice',
            detail: 'Unrecognized key: "unitPrice"',
          },
        ],
      ],
      [
        'an unknown field whose name needs escaping',
        { items: [espresso], 'a/b~c': true },
        [{ pointer: '/a~1b~0c', detail: 'Unrecognized key: "a/b~c"' }],
      ],
    ])('for %s', async (_case, body, errors) => {
      const response = await placeOrder(app, customer, body);

      expect(response.statusCode).toBe(422);
      expect(response.headers['content-type']).toMatch(
        /^application\/problem\+json/,
      );
      expect(response.json()).toEqual({
        type: 'https://orders.example/problems/unprocessable-entity',
        title: 'Unprocessable Entity',
        status: 422,
        detail: 'The request body is invalid.',
        instance: '/api/v1/orders',
        errors,
      });
    });
  });

  it('answers 422 listing every unknown Product', async () => {
    const response = await placeOrder(app, customer, {
      items: [
        { productId: 'p-unknown-1', quantity: 1 },
        { productId: 'p-espresso', quantity: 1 },
        { productId: 'p-unknown-2', quantity: 1 },
      ],
    });

    expect(response.statusCode).toBe(422);
    expect(response.headers['content-type']).toMatch(
      /^application\/problem\+json/,
    );
    expect(response.json()).toEqual({
      type: 'https://orders.example/problems/unknown-products',
      title: 'Unknown Products',
      status: 422,
      detail: 'Some Products are not in the Catalog.',
      instance: '/api/v1/orders',
      unknownProductIds: ['p-unknown-1', 'p-unknown-2'],
    });
  });

  it('answers 400 Problem Details for a malformed JSON body', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/orders',
      headers: { authorization: customer, 'content-type': 'application/json' },
      payload: '{"items": [',
    });

    expect(response.statusCode).toBe(400);
    expect(response.headers['content-type']).toMatch(
      /^application\/problem\+json/,
    );
    expect(response.json()).toMatchObject({
      type: 'https://orders.example/problems/bad-request',
      title: 'Bad Request',
      status: 400,
      instance: '/api/v1/orders',
    });
  });

  it.each([
    ['text/plain', '{"items":[{"productId":"p-espresso","quantity":1}]}'],
    ['application/xml', '<items/>'],
    ['application/x-www-form-urlencoded', 'items=1'],
  ])(
    'answers 415 Problem Details for a %s body',
    async (contentType, payload) => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/orders',
        headers: { authorization: customer, 'content-type': contentType },
        payload,
      });

      expect(response.statusCode).toBe(415);
      expect(response.headers['content-type']).toMatch(
        /^application\/problem\+json/,
      );
      expect(response.json()).toMatchObject({
        type: 'https://orders.example/problems/unsupported-media-type',
        title: 'Unsupported Media Type',
        status: 415,
        instance: '/api/v1/orders',
      });
    },
  );

  it('answers 403 when Staff tries to place an Order', async () => {
    const response = await placeOrder(app, staff, {
      items: [{ productId: 'p-espresso', quantity: 1 }],
    });

    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({
      type: 'https://orders.example/problems/forbidden',
      status: 403,
    });
  });

  describe('reading an Order', () => {
    it('returns the Customer their own Order as it was placed', async () => {
      const placed = await placedOrder();

      const response = await getOrder(app, customer, placed.id);

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(placed);
    });

    it("returns any Customer's Order to Staff", async () => {
      const placed = await placedOrder();

      const response = await getOrder(app, staff, placed.id);

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(placed);
    });

    it("answers 404 when a Customer asks for another Customer's Order", async () => {
      const placed = await placedOrder();

      const response = await getOrder(app, otherCustomer, placed.id);

      expect(response.statusCode).toBe(404);
      expect(response.json()).toMatchObject({
        type: 'https://orders.example/problems/not-found',
        status: 404,
      });
    });

    it('answers 404 for an Order that does not exist', async () => {
      const response = await getOrder(
        app,
        staff,
        '019b3a4e-0000-7000-8000-000000000000',
      );

      expect(response.statusCode).toBe(404);
    });

    it('answers 400 naming the parameter when the id is not a UUID', async () => {
      const response = await getOrder(app, customer, 'not-a-uuid');

      expect(response.statusCode).toBe(400);
      expect(response.headers['content-type']).toMatch(
        /^application\/problem\+json/,
      );
      expect(response.json()).toEqual({
        type: 'https://orders.example/problems/bad-request',
        title: 'Bad Request',
        status: 400,
        detail: 'The request has invalid parameters.',
        instance: '/api/v1/orders/not-a-uuid',
        errors: [{ parameter: 'id', detail: 'Invalid UUID' }],
      });
    });
  });
});

describe('Order storage', () => {
  let client: Client;

  beforeAll(async () => {
    client = new Client({ connectionString: inject('databaseUrl') });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
  });

  it('refuses a negative total', async () => {
    await expect(
      client.query(
        `INSERT INTO orders (customer_id, total, currency)
         VALUES ('u-1', -1, 'UAH')`,
      ),
    ).rejects.toMatchObject({ constraint: 'orders_total_check' });
  });

  it('refuses a negative unit price', async () => {
    await client.query('BEGIN');
    try {
      const { rows } = await client.query<{ id: string }>(
        `INSERT INTO orders (customer_id, total, currency)
         VALUES ('u-1', 0, 'UAH') RETURNING id`,
      );
      await expect(
        client.query(
          `INSERT INTO order_items
             (order_id, product_id, product_name, quantity, unit_price, currency)
           VALUES ($1, 'p-espresso', 'Espresso', 1, -1, 'UAH')`,
          [rows[0]?.id],
        ),
      ).rejects.toMatchObject({ constraint: 'order_items_unit_price_check' });
    } finally {
      await client.query('ROLLBACK');
    }
  });
});
