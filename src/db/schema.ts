import { relations, type SQL, sql } from 'drizzle-orm';
import {
  bigint,
  char,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { Currency } from '../common/money.js';
import { OrderLimits } from '../orders/domain/order-limits.js';
import { CancelledBy, OrderStatus } from '../orders/domain/order-status.js';

/**
 * `column IN ('a', 'b')` from an `as const` object, so a `CHECK` lists the
 * same values as the TypeScript type (ADR 0002). `sql.raw`: a bound
 * parameter is not allowed in DDL. The values are our own constants, never
 * input.
 */
function isOneOf(column: AnyPgColumn, values: Record<string, string>): SQL {
  const list = Object.values(values)
    .map((value) => `'${value}'`)
    .join(', ');
  return sql`${column} IN (${sql.raw(list)})`;
}

const uuidv7 = sql`uuidv7()`;

/** `timestamptz`, read as a `Date`, set by the database's `now()`. */
const timestamptz = () => timestamp({ withTimezone: true, mode: 'date' });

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
    check(
      'products_currency_check',
      sql`${table.currency} = ${sql.raw(`'${Currency.UAH}'`)}`,
    ),
    // The contract promises `amount >= 0`, and responses are not parsed.
    check('products_price_check', sql`${table.price} >= 0`),
  ],
);

/**
 * One Order per row. `id` is UUIDv7, so its order is `created_at` order.
 * The `*_at` columns other than `created_at` and `updated_at` are set by
 * the status transitions.
 */
export const orders = pgTable(
  'orders',
  {
    id: uuid().primaryKey().default(uuidv7),
    // The monolith user id from the token's `sub`.
    customerId: text().notNull(),
    status: text().$type<OrderStatus>().notNull().default(OrderStatus.Pending),
    total: bigint({ mode: 'number' }).notNull(),
    currency: char({ length: 3 }).$type<Currency>().notNull(),
    createdAt: timestamptz().notNull().defaultNow(),
    updatedAt: timestamptz().notNull().defaultNow(),
    paidAt: timestamptz(),
    shippedAt: timestamptz(),
    deliveredAt: timestamptz(),
    cancelledAt: timestamptz(),
    cancelledBy: text().$type<CancelledBy>(),
  },
  (table) => [
    check('orders_status_check', isOneOf(table.status, OrderStatus)),
    check('orders_cancelled_by_check', isOneOf(table.cancelledBy, CancelledBy)),
    check('orders_currency_check', isOneOf(table.currency, Currency)),
    // The contract promises `amount >= 0`, and responses are not parsed.
    check('orders_total_check', sql`${table.total} >= 0`),
    // The listing's keyset walks `id` (UUIDv7, so creation order), so each
    // filter's index ends in `id`: a page is a short index range scan in
    // either direction, however deep.
    // A Customer's own Orders.
    index('orders_customer_id_id_idx').on(
      table.customerId,
      table.id.desc().nullsFirst(),
    ),
    // Staff's queue by status.
    index('orders_status_id_idx').on(
      table.status,
      table.id.desc().nullsFirst(),
    ),
  ],
);

/**
 * The Order Items of an Order, immutable once created. `id` is UUIDv7, so
 * `ORDER BY id` returns them in the order the Customer sent them.
 * `product_name` and `unit_price` are snapshots taken from the Catalog.
 */
export const orderItems = pgTable(
  'order_items',
  {
    id: uuid().primaryKey().default(uuidv7),
    orderId: uuid()
      .notNull()
      .references(() => orders.id),
    productId: text()
      .notNull()
      .references(() => products.id),
    productName: text().notNull(),
    quantity: integer().notNull(),
    unitPrice: bigint({ mode: 'number' }).notNull(),
    currency: char({ length: 3 }).$type<Currency>().notNull(),
  },
  (table) => [
    check(
      'order_items_quantity_check',
      sql`${table.quantity} BETWEEN ${sql.raw(String(OrderLimits.minQuantity))} AND ${sql.raw(String(OrderLimits.maxQuantity))}`,
    ),
    check('order_items_currency_check', isOneOf(table.currency, Currency)),
    // The contract promises `amount >= 0`, and responses are not parsed.
    check('order_items_unit_price_check', sql`${table.unitPrice} >= 0`),
    // Also serves lookups of an Order's items by `order_id`.
    unique('order_items_order_id_product_id_key').on(
      table.orderId,
      table.productId,
    ),
  ],
);

export const ordersRelations = relations(orders, ({ many }) => ({
  items: many(orderItems),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
}));
