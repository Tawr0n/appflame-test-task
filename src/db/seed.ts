import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { Currency } from '../common/money.js';
import { parseDatabaseEnv } from '../config/env.js';
import { products } from './schema.js';

/**
 * The demo Catalog. Ids are explicit and readable, so a rerun hits the same
 * keys and inserts nothing.
 */
const CATALOG: (typeof products.$inferInsert)[] = [
  { id: 'p-espresso', name: 'Espresso', price: 6000, currency: Currency.UAH },
  {
    id: 'p-cappuccino',
    name: 'Cappuccino',
    price: 8500,
    currency: Currency.UAH,
  },
  { id: 'p-croissant', name: 'Croissant', price: 7000, currency: Currency.UAH },
  {
    id: 'p-beans-1kg',
    name: 'Coffee beans, 1 kg',
    price: 89_000,
    currency: Currency.UAH,
  },
];

/**
 * Loads the demo Catalog idempotently. `db:seed`, `db:setup` and the test
 * `globalSetup` all call this. Returns how many Products it inserted.
 */
export async function runSeed(databaseUrl: string): Promise<number> {
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  try {
    const inserted = await drizzle({ client: pool, casing: 'snake_case' })
      .insert(products)
      .values(CATALOG)
      .onConflictDoNothing()
      .returning({ id: products.id });
    return inserted.length;
  } finally {
    await pool.end();
  }
}

// `pnpm db:seed` runs this file directly.
if (import.meta.main) {
  await runSeed(parseDatabaseEnv(process.env).DATABASE_URL);
}
