import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runSeed } from '../src/db/seed.js';
import { createTestApp } from './support/app.js';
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

  it('lists the seeded Products to a Customer', async () => {
    const token = await tokenFor({ sub: 'u-customer', role: 'customer' });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/products',
      headers: bearer(token),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: SEEDED_CATALOG });
  });

  it('lists the seeded Products to Staff', async () => {
    const token = await tokenFor({ sub: 'u-staff', role: 'staff' });

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/products',
      headers: bearer(token),
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: SEEDED_CATALOG });
  });

  it('changes nothing when the Catalog is seeded a second time', async () => {
    // `globalSetup` has already seeded once.
    const inserted = await runSeed(inject('databaseUrl'));

    const token = await tokenFor({ sub: 'u-customer', role: 'customer' });
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/products',
      headers: bearer(token),
    });

    expect(inserted).toBe(0);
    expect(response.json()).toEqual({ items: SEEDED_CATALOG });
  });
});
