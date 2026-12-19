import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { Role } from '../src/auth/role.js';
import { runSeed } from '../src/db/seed.js';
import { createTestApp } from './support/app.js';
import { getCatalog } from './support/catalog.js';
import { bearer, tokenFor } from './support/tokens.js';

const SEEDED_CATALOG = [
  {
    id: 'p-beans-1kg',
    name: 'Coffee beans, 1 kg',
    price: { amount: 89_000, currency: 'UAH' },
  },
  {
    id: 'p-cappuccino',
    name: 'Cappuccino',
    price: { amount: 8500, currency: 'UAH' },
  },
  {
    id: 'p-croissant',
    name: 'Croissant',
    price: { amount: 7000, currency: 'UAH' },
  },
  {
    id: 'p-espresso',
    name: 'Espresso',
    price: { amount: 6000, currency: 'UAH' },
  },
];

describe('Catalog', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it.each([
    ['a Customer', Role.Customer],
    ['Staff', Role.Staff],
  ])('lists the seeded Products to %s', async (_caller, role) => {
    const token = await tokenFor({ sub: 'u-1', role });

    const response = await getCatalog(app, bearer(token));

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: SEEDED_CATALOG });
  });

  it('changes nothing when the Catalog is seeded a second time', async () => {
    // `globalSetup` has already seeded once.
    const inserted = await runSeed(inject('databaseUrl'));

    const token = await tokenFor({ sub: 'u-1', role: Role.Customer });
    const response = await getCatalog(app, bearer(token));

    expect(inserted).toBe(0);
    expect(response.json()).toEqual({ items: SEEDED_CATALOG });
  });

  it('refuses to store a Product with a negative price', async () => {
    const client = new Client({ connectionString: inject('databaseUrl') });
    await client.connect();
    try {
      await expect(
        client.query(
          `INSERT INTO products (id, name, price, currency)
           VALUES ('p-negative', 'Negative', -1, 'UAH')`,
        ),
      ).rejects.toMatchObject({ constraint: 'products_price_check' });
    } finally {
      await client.end();
    }
  });
});
