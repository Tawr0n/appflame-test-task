import { sql } from 'drizzle-orm';
import { bigint, char, check, pgTable, text } from 'drizzle-orm/pg-core';
import { Currency } from '../common/money.js';

/**
 * The seeded, read-only Catalog. `id` is opaque: Products belong to the
 * monolith, so the service assumes nothing about their id format.
 */
export const products = pgTable(
  'products',
  {
    id: text().primaryKey(),
    name: text().notNull(),
    // Minor units; `number` mode is exact up to 2^53, far above any price.
    price: bigint({ mode: 'number' }).notNull(),
    currency: char({ length: 3 }).$type<Currency>().notNull(),
  },
  (table) => [
    // `sql.raw`: a bound parameter is not allowed in DDL. The value is our
    // own constant, never input.
    check(
      'products_currency_check',
      sql`${table.currency} = ${sql.raw(`'${Currency.UAH}'`)}`,
    ),
    // The contract promises `amount >= 0`, and responses are not parsed.
    check('products_price_check', sql`${table.price} >= 0`),
  ],
);
