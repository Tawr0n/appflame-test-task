import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import type { LightMyRequestResponse } from 'fastify';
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
import { OrderStatus } from '../src/orders/domain/order-status.js';
import { createTestApp } from './support/app.js';
import {
  getOrder,
  listOrders,
  placeOrder,
  setOrderStatus,
  truncateOrders,
} from './support/orders.js';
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

  describe('listing Orders', () => {
    /** Places an Order with one Order Item as `authorization`; returns its id. */
    async function placeAs(authorization: string): Promise<string> {
      const response = await placeOrder(app, authorization, {
        items: [{ productId: 'p-espresso', quantity: 1 }],
      });
      expect(response.statusCode).toBe(201);
      return response.json<{ id: string }>().id;
    }

    /** The ids of the Orders on a listed page, in order. */
    function idsOf(response: LightMyRequestResponse): string[] {
      return response
        .json<{ items: { id: string }[] }>()
        .items.map((order) => order.id);
    }

    it('shows a Customer only their own Orders, newest first', async () => {
      const first = await placeAs(customer);
      await placeAs(otherCustomer);
      const second = await placeAs(customer);

      const response = await listOrders(app, customer);

      expect(response.statusCode).toBe(200);
      const body = response.json<{ items: { id: string }[] }>();
      expect(body).toEqual({
        items: [
          (await getOrder(app, customer, second)).json(),
          (await getOrder(app, customer, first)).json(),
        ],
        nextCursor: null,
      });
    });

    it('answers 403 when a Customer filters by another Customer', async () => {
      const response = await listOrders(app, customer, 'customerId=u-2');

      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({
        type: 'https://orders.example/problems/forbidden',
        status: 403,
        instance: '/api/v1/orders?customerId=u-2',
      });
    });

    it('lets a Customer filter by their own id', async () => {
      const own = await placeAs(customer);
      await placeAs(otherCustomer);

      const response = await listOrders(app, customer, 'customerId=u-1');

      expect(response.statusCode).toBe(200);
      expect(idsOf(response)).toEqual([own]);
    });

    it('lets a Customer filter their own Orders by status', async () => {
      const paid = await placeAs(customer);
      await placeAs(customer);
      const othersPaid = await placeAs(otherCustomer);
      await setOrderStatus(paid, OrderStatus.Paid);
      await setOrderStatus(othersPaid, OrderStatus.Paid);

      const response = await listOrders(app, customer, 'status=paid');

      expect(response.statusCode).toBe(200);
      expect(idsOf(response)).toEqual([paid]);
    });

    it("lists every Customer's Orders to Staff, and filters them by Customer", async () => {
      const first = await placeAs(customer);
      const second = await placeAs(otherCustomer);
      const third = await placeAs(customer);

      const all = await listOrders(app, staff);
      const filtered = await listOrders(app, staff, 'customerId=u-2');

      expect(idsOf(all)).toEqual([third, second, first]);
      expect(filtered.statusCode).toBe(200);
      expect(idsOf(filtered)).toEqual([second]);
    });

    it('lets Staff filter by a repeated status', async () => {
      const pending = await placeAs(customer);
      const paid = await placeAs(customer);
      const shipped = await placeAs(otherCustomer);
      await setOrderStatus(paid, OrderStatus.Paid);
      await setOrderStatus(shipped, OrderStatus.Shipped);

      const both = await listOrders(app, staff, 'status=paid&status=shipped');
      const one = await listOrders(app, staff, 'status=pending');

      expect(both.statusCode).toBe(200);
      expect(idsOf(both)).toEqual([shipped, paid]);
      expect(idsOf(one)).toEqual([pending]);
    });

    it('lets Staff combine the status and Customer filters', async () => {
      const paidByOne = await placeAs(customer);
      await placeAs(customer);
      const paidByOther = await placeAs(otherCustomer);
      await setOrderStatus(paidByOne, OrderStatus.Paid);
      await setOrderStatus(paidByOther, OrderStatus.Paid);

      const response = await listOrders(
        app,
        staff,
        'status=paid&customerId=u-1',
      );

      expect(idsOf(response)).toEqual([paidByOne]);
    });

    it('sorts newest first by default and on sort=-createdAt, oldest first on sort=createdAt', async () => {
      const first = await placeAs(customer);
      const second = await placeAs(customer);
      const third = await placeAs(customer);

      const byDefault = await listOrders(app, staff);
      const newestFirst = await listOrders(app, staff, 'sort=-createdAt');
      const oldestFirst = await listOrders(app, staff, 'sort=createdAt');

      expect(idsOf(byDefault)).toEqual([third, second, first]);
      expect(idsOf(newestFirst)).toEqual([third, second, first]);
      expect(oldestFirst.statusCode).toBe(200);
      expect(idsOf(oldestFirst)).toEqual([first, second, third]);
    });

    describe('page by page', () => {
      interface Page {
        items: { id: string }[];
        nextCursor: string | null;
      }

      /** The ids of the Orders on a page, in order. */
      function idsOn({ items }: Page): string[] {
        return items.map((order) => order.id);
      }

      /** Places `count` Orders as `customer`, one after another; oldest first. */
      async function placeMany(count: number): Promise<string[]> {
        const ids: string[] = [];
        for (let index = 0; index < count; index++) {
          ids.push(await placeAs(customer));
        }
        return ids;
      }

      async function page(query: string): Promise<Page> {
        const response = await listOrders(app, staff, query);
        expect(response.statusCode).toBe(200);
        return response.json<Page>();
      }

      it('pages newest first until nextCursor is null, the full last page included', async () => {
        const ids = await placeMany(4);

        const first = await page('limit=2');
        const second = await page(`limit=2&cursor=${String(first.nextCursor)}`);

        expect(idsOn(first)).toEqual([ids[3], ids[2]]);
        expect(first.nextCursor).toEqual(expect.any(String));
        expect(idsOn(second)).toEqual([ids[1], ids[0]]);
        expect(second.nextCursor).toBeNull();
      });

      it('pages oldest first, carrying the direction in the cursor', async () => {
        const ids = await placeMany(3);

        const first = await page('limit=2&sort=createdAt');
        // No `sort` on the next page: the cursor knows the direction.
        const second = await page(`limit=2&cursor=${String(first.nextCursor)}`);

        expect(idsOn(first)).toEqual([ids[0], ids[1]]);
        expect(second).toEqual({
          items: [expect.objectContaining({ id: ids[2] })],
          nextCursor: null,
        });
      });

      it('keeps pages stable while new Orders arrive', async () => {
        const ids = await placeMany(4);

        const newest = await page('limit=2');
        const oldest = await page('limit=2&sort=createdAt');
        const arrived = await placeAs(otherCustomer);
        const newestNext = await page(
          `limit=2&cursor=${String(newest.nextCursor)}`,
        );
        const oldestNext = await page(
          `limit=2&cursor=${String(oldest.nextCursor)}`,
        );

        // Newest first: the new Order is before the cursor, so it neither
        // shifts nor repeats the older pages.
        expect(idsOn(newestNext)).toEqual([ids[1], ids[0]]);
        expect(newestNext.nextCursor).toBeNull();
        // Oldest first: the new Order joins the end of the walk.
        expect(idsOn(oldestNext)).toEqual([ids[2], ids[3]]);
        const last = await page(
          `limit=2&cursor=${String(oldestNext.nextCursor)}`,
        );
        expect(idsOn(last)).toEqual([arrived]);
        expect(last.nextCursor).toBeNull();
      });

      it('pages through a repeated status filter', async () => {
        const ids = await placeMany(4);
        await setOrderStatus(ids[0] ?? '', OrderStatus.Paid);
        await setOrderStatus(ids[1] ?? '', OrderStatus.Shipped);
        await setOrderStatus(ids[3] ?? '', OrderStatus.Paid);

        const first = await page('limit=2&status=paid&status=shipped');
        const second = await page(
          `limit=2&status=paid&status=shipped&cursor=${String(first.nextCursor)}`,
        );

        expect(idsOn(first)).toEqual([ids[3], ids[1]]);
        expect(idsOn(second)).toEqual([ids[0]]);
        expect(second.nextCursor).toBeNull();
      });

      it('returns 20 Orders per page by default', async () => {
        await placeMany(21);

        const first = await page('');
        const second = await page(`cursor=${String(first.nextCursor)}`);

        expect(first.items).toHaveLength(20);
        expect(second.items).toHaveLength(1);
        expect(second.nextCursor).toBeNull();
      });
    });

    describe('answers 400 naming each invalid query parameter', () => {
      /** base64url JSON, shaped like a cursor or not. */
      function cursorOf(value: unknown): string {
        return Buffer.from(JSON.stringify(value)).toString('base64url');
      }
      const ascending = cursorOf({
        id: '019b3a4e-0000-7000-8000-000000000000',
        dir: 'asc',
      });

      it.each([
        [
          'limit=abc',
          [
            {
              parameter: 'limit',
              detail: 'Invalid input: expected number, received NaN',
            },
          ],
        ],
        [
          'limit=',
          [
            {
              parameter: 'limit',
              detail: 'Too small: expected number to be >=1',
            },
          ],
        ],
        [
          'limit=101',
          [
            {
              parameter: 'limit',
              detail: 'Too big: expected number to be <=100',
            },
          ],
        ],
        [
          'limit=1.5',
          [
            {
              parameter: 'limit',
              detail: 'Invalid input: expected int, received number',
            },
          ],
        ],
        [
          'sort=price',
          [
            {
              parameter: 'sort',
              detail:
                'Invalid option: expected one of "-createdAt"|"createdAt"',
            },
          ],
        ],
        [
          'status=lost',
          [
            {
              parameter: 'status',
              detail:
                'Invalid option: expected one of "pending"|"paid"|"shipped"|"delivered"|"cancelled"',
            },
          ],
        ],
        [
          'customerId=u-1&customerId=u-2',
          [
            {
              parameter: 'customerId',
              detail: 'Invalid input: expected string, received array',
            },
          ],
        ],
        ['page=2', [{ parameter: 'page', detail: 'Unrecognized key: "page"' }]],
        [
          'cursor=not!base64',
          [{ parameter: 'cursor', detail: 'Invalid base64url-encoded string' }],
        ],
        [
          `cursor=${Buffer.from('not json').toString('base64url')}`,
          [{ parameter: 'cursor', detail: 'Invalid cursor' }],
        ],
        [
          `cursor=${cursorOf({ id: 'not-a-uuid', dir: 'asc' })}`,
          [{ parameter: 'cursor', detail: 'Invalid cursor' }],
        ],
        [
          `cursor=${cursorOf({ id: '019b3a4e-0000-7000-8000-000000000000', dir: 'up' })}`,
          [{ parameter: 'cursor', detail: 'Invalid cursor' }],
        ],
        [
          `cursor=${ascending}&sort=-createdAt`,
          [
            {
              parameter: 'sort',
              detail: 'sort does not match the direction of the cursor',
            },
          ],
        ],
      ])('for %s', async (query, errors) => {
        const response = await listOrders(app, staff, query);

        expect(response.statusCode).toBe(400);
        expect(response.headers['content-type']).toMatch(
          /^application\/problem\+json/,
        );
        expect(response.json()).toEqual({
          type: 'https://orders.example/problems/bad-request',
          title: 'Bad Request',
          status: 400,
          detail: 'The request has invalid parameters.',
          instance: `/api/v1/orders?${query}`,
          errors,
        });
      });

      it('accepts a sort that matches the cursor', async () => {
        const response = await listOrders(
          app,
          staff,
          `cursor=${ascending}&sort=createdAt`,
        );

        expect(response.statusCode).toBe(200);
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
