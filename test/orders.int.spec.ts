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
import {
  actOnOrder,
  getOrder,
  placeOrder,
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

  describe('moving an Order through its lifecycle', () => {
    type Action = 'pay' | 'ship' | 'deliver' | 'cancel';
    type Status = 'pending' | 'paid' | 'shipped' | 'delivered' | 'cancelled';

    /** The Staff actions that bring a new Order to each status. */
    const PATH_TO: Record<Status, Action[]> = {
      pending: [],
      paid: ['pay'],
      shipped: ['pay', 'ship'],
      delivered: ['pay', 'ship', 'deliver'],
      cancelled: ['cancel'],
    };

    /** Places an Order as `customer` and has Staff move it to `status`. */
    async function orderIn(status: Status): Promise<{ id: string }> {
      let order = await placedOrder();
      for (const action of PATH_TO[status]) {
        const response = await actOnOrder(app, staff, order.id, action);
        expect(response.statusCode).toBe(200);
        order = response.json();
      }
      return order;
    }

    it('lets Staff pay a Pending Order', async () => {
      const placed = await placedOrder();

      const response = await actOnOrder(app, staff, placed.id, 'pay');

      expect(response.statusCode).toBe(200);
      const order = response.json<{ paidAt: string }>();
      expect(order.paidAt).toMatch(ISO_UTC);
      expect(order).toEqual({
        ...placed,
        status: 'paid',
        paidAt: order.paidAt,
        updatedAt: order.paidAt,
      });
    });

    it('lets Staff ship a Paid Order', async () => {
      const paid = await orderIn('paid');

      const response = await actOnOrder(app, staff, paid.id, 'ship');

      expect(response.statusCode).toBe(200);
      const order = response.json<{ shippedAt: string }>();
      expect(order.shippedAt).toMatch(ISO_UTC);
      expect(order).toEqual({
        ...paid,
        status: 'shipped',
        shippedAt: order.shippedAt,
        updatedAt: order.shippedAt,
      });
    });

    it('lets Staff deliver a Shipped Order', async () => {
      const shipped = await orderIn('shipped');

      const response = await actOnOrder(app, staff, shipped.id, 'deliver');

      expect(response.statusCode).toBe(200);
      const order = response.json<{ deliveredAt: string }>();
      expect(order.deliveredAt).toMatch(ISO_UTC);
      expect(order).toEqual({
        ...shipped,
        status: 'delivered',
        deliveredAt: order.deliveredAt,
        updatedAt: order.deliveredAt,
      });
    });

    it.each([
      ['a Customer', 'their own Pending', 'pending', 'customer'],
      ['Staff', 'a Pending', 'pending', 'staff'],
      ['Staff', 'a Paid', 'paid', 'staff'],
    ] as const)(
      'lets %s cancel %s Order, recording who cancelled',
      async (_who, _what, status, role) => {
        const before = await orderIn(status);
        const caller = role === 'customer' ? customer : staff;

        const response = await actOnOrder(app, caller, before.id, 'cancel');

        expect(response.statusCode).toBe(200);
        const order = response.json<{ cancelledAt: string }>();
        expect(order.cancelledAt).toMatch(ISO_UTC);
        expect(order).toEqual({
          ...before,
          status: 'cancelled',
          cancelledAt: order.cancelledAt,
          cancelledBy: role,
          updatedAt: order.cancelledAt,
        });
      },
    );

    it('keeps the Order readable in its new status', async () => {
      const placed = await placedOrder();
      const paid = await actOnOrder(app, staff, placed.id, 'pay');

      const response = await getOrder(app, customer, placed.id);

      expect(response.json()).toEqual(paid.json());
    });

    it.each([
      ['pay', 'paid'],
      ['pay', 'shipped'],
      ['ship', 'pending'],
      ['ship', 'shipped'],
      ['deliver', 'pending'],
      ['deliver', 'paid'],
      ['cancel', 'shipped'],
      // Delivered and Cancelled are final.
      ['pay', 'delivered'],
      ['ship', 'delivered'],
      ['deliver', 'delivered'],
      ['cancel', 'delivered'],
      ['pay', 'cancelled'],
      ['ship', 'cancelled'],
      ['deliver', 'cancelled'],
      ['cancel', 'cancelled'],
    ] as const)(
      'answers 409 to %s on a %s Order, leaving it unchanged',
      async (action, status) => {
        const before = await orderIn(status);

        const response = await actOnOrder(app, staff, before.id, action);

        expect(response.statusCode).toBe(409);
        expect(response.headers['content-type']).toMatch(
          /^application\/problem\+json/,
        );
        expect(response.json()).toMatchObject({
          type: 'https://orders.example/problems/conflict',
          status: 409,
          instance: `/api/v1/orders/${before.id}/${action}`,
        });
        expect((await getOrder(app, staff, before.id)).json()).toEqual(before);
      },
    );

    it.each([
      ['pay', 'pending'],
      ['ship', 'paid'],
      ['deliver', 'shipped'],
      ['cancel', 'paid'],
    ] as const)(
      'answers 403 when a Customer tries to %s their own %s Order',
      async (action, status) => {
        const before = await orderIn(status);

        const response = await actOnOrder(app, customer, before.id, action);

        expect(response.statusCode).toBe(403);
        expect(response.json()).toMatchObject({
          type: 'https://orders.example/problems/forbidden',
          status: 403,
        });
        expect((await getOrder(app, staff, before.id)).json()).toEqual(before);
      },
    );

    it.each([
      ['pay', 'pending'],
      ['ship', 'paid'],
      ['deliver', 'shipped'],
      ['cancel', 'pending'],
      ['cancel', 'paid'],
    ] as const)(
      "answers 404 when a Customer tries to %s another Customer's %s Order",
      async (action, status) => {
        const before = await orderIn(status);

        const response = await actOnOrder(
          app,
          otherCustomer,
          before.id,
          action,
        );

        expect(response.statusCode).toBe(404);
        expect(response.json()).toMatchObject({
          type: 'https://orders.example/problems/not-found',
          status: 404,
        });
        expect((await getOrder(app, staff, before.id)).json()).toEqual(before);
      },
    );

    it.each(['pay', 'ship', 'deliver', 'cancel'] as const)(
      'answers 404 to %s on an Order that does not exist',
      async (action) => {
        const response = await actOnOrder(
          app,
          staff,
          '019b3a4e-0000-7000-8000-000000000000',
          action,
        );

        expect(response.statusCode).toBe(404);
      },
    );

    it('lets exactly one of two concurrent transitions win', async () => {
      const { id } = await placedOrder();
      // Holding the row lock makes both requests read the Order as Pending
      // and then queue their conditional UPDATEs behind the lock, so the
      // loser is decided by `WHERE status = 'pending'`, not by the table.
      const blocker = new Client({ connectionString: inject('databaseUrl') });
      await blocker.connect();
      try {
        await blocker.query('BEGIN');
        await blocker.query(
          'UPDATE orders SET updated_at = updated_at WHERE id = $1',
          [id],
        );

        const racing = Promise.all([
          actOnOrder(app, customer, id, 'cancel'),
          actOnOrder(app, staff, id, 'cancel'),
        ]);
        await waitForLockWaiters(blocker, 2);
        await blocker.query('ROLLBACK');
        const responses = await racing;

        expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 409]);
        const winner = responses.find((r) => r.statusCode === 200);
        const loser = responses.find((r) => r.statusCode === 409);
        expect(loser?.json()).toMatchObject({
          type: 'https://orders.example/problems/conflict',
        });
        expect((await getOrder(app, staff, id)).json()).toEqual(winner?.json());
      } finally {
        await blocker.end();
      }
    });

    it('answers 400 naming the parameter when the id is not a UUID', async () => {
      const response = await actOnOrder(app, staff, 'not-a-uuid', 'pay');

      expect(response.statusCode).toBe(400);
      expect(response.json()).toMatchObject({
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

/**
 * Waits until `count` other sessions are blocked on a lock, such as the
 * row lock `client` holds. Fails after 5 s.
 */
async function waitForLockWaiters(client: Client, count: number) {
  const deadline = Date.now() + 5000;
  for (;;) {
    // Inside a transaction, statistics views keep their first snapshot.
    await client.query('SELECT pg_stat_clear_snapshot()');
    const { rows } = await client.query<{ waiting: number }>(
      `SELECT count(*)::int AS waiting FROM pg_stat_activity
       WHERE datname = current_database()
         AND wait_event_type = 'Lock'
         AND pid <> pg_backend_pid()`,
    );
    if ((rows[0]?.waiting ?? 0) >= count) {
      return;
    }
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${String(count)} lock waiters`);
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
