import { z } from 'zod';
import { cursorParamSchema, SortDirection } from '../common/cursor.js';
import { moneySchema } from '../common/money.js';
import { OrderLimits } from './domain/order-limits.js';
import { CancelledBy, OrderStatus } from './domain/order-status.js';

const placeOrderItemSchema = z.strictObject({
  // Opaque: Products belong to the monolith. Whether it exists is checked
  // by the service, which reports `unknownProductIds`.
  productId: z.string().min(1).max(64),
  quantity: z.int().min(OrderLimits.minQuantity).max(OrderLimits.maxQuantity),
});

/**
 * `POST /api/v1/orders`: what a Customer asks for. The server sets prices,
 * so an unknown field such as `unitPrice` is rejected, not ignored.
 */
export const placeOrderBodySchema = z
  .strictObject({
    items: z
      .array(placeOrderItemSchema)
      .min(OrderLimits.minItems)
      .max(OrderLimits.maxItems)
      // The service never merges Order Items: a repeated Product is an
      // error, reported on the repeat.
      .superRefine((items, context) => {
        const seen = new Set<string>();
        items.forEach(({ productId }, index) => {
          if (seen.has(productId)) {
            context.addIssue({
              code: 'custom',
              message: 'Duplicate productId: each Product may appear only once',
              path: [index, 'productId'],
            });
          }
          seen.add(productId);
        });
      }),
  })
  // Swagger UI's "Try it out" starts from this; a generated one names a
  // Product (`"string"`) that the seeded Catalog lacks.
  .meta({ example: { items: [{ productId: 'p-espresso', quantity: 2 }] } });
export type PlaceOrderBody = z.infer<typeof placeOrderBodySchema>;

/** The `{id}` path parameter. */
export const orderIdSchema = z.uuid();

export const orderItemSchema = z.object({
  productId: z.string(),
  // A snapshot of the Product name when the Order was placed.
  productName: z.string(),
  quantity: z.int(),
  // A snapshot of the Product price when the Order was placed.
  unitPrice: moneySchema,
  lineTotal: moneySchema,
});
export type OrderItem = z.infer<typeof orderItemSchema>;

const timestamp = z.iso.datetime();

/** An Order as the API returns it. Timestamps are ISO 8601 UTC. */
export const orderSchema = z.object({
  id: z.uuid(),
  customerId: z.string(),
  status: z.enum(OrderStatus),
  items: z.array(orderItemSchema),
  total: moneySchema,
  createdAt: timestamp,
  updatedAt: timestamp,
  paidAt: timestamp.nullable(),
  shippedAt: timestamp.nullable(),
  deliveredAt: timestamp.nullable(),
  cancelledAt: timestamp.nullable(),
  cancelledBy: z.enum(CancelledBy).nullable(),
});
export type Order = z.infer<typeof orderSchema>;

/**
 * How `GET /api/v1/orders` sorts. The keyset walks UUIDv7 `id`, which is
 * insertion order: `createdAt` is the transaction's start, so two Orders
 * placed at nearly the same moment may list with `createdAt` out of order.
 */
export const OrderSort = {
  NewestFirst: '-createdAt',
  OldestFirst: 'createdAt',
} as const;
export type OrderSort = (typeof OrderSort)[keyof typeof OrderSort];

/** The direction of the `id` keyset for each `sort` value. */
export const orderSortDirection = {
  [OrderSort.NewestFirst]: SortDirection.Desc,
  [OrderSort.OldestFirst]: SortDirection.Asc,
} as const satisfies Record<OrderSort, SortDirection>;

/**
 * `GET /api/v1/orders` query parameters. Strict: an unknown parameter is a
 * `400`, not silently ignored.
 */
export const listOrdersQuerySchema = z
  .strictObject({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(20)
      .describe('How many Orders a page holds.'),
    cursor: cursorParamSchema
      .optional()
      .describe(
        'The `nextCursor` of the previous page. Opaque: pass it back as it came. The filters are not in it, so send them again.',
      ),
    // Repeatable: `?status=paid&status=shipped`. One value arrives as a
    // string, several as an array.
    status: z
      .preprocess((value) => [value].flat(), z.array(z.enum(OrderStatus)))
      .optional()
      .describe(
        'Only Orders in any of these statuses. Repeat it: `?status=paid&status=shipped`.',
      ),
    // A single value: a repeated `customerId` arrives as an array and fails.
    customerId: z
      .string()
      .min(1)
      .optional()
      .describe(
        "Only this Customer's Orders. A Customer always sees only their own, and another Customer's id is `403`.",
      ),
    // No `.default()`: an absent `sort` must be told apart from one that
    // contradicts the cursor. Absent means `-createdAt`, or the cursor's
    // direction.
    sort: z
      .enum(OrderSort)
      .optional()
      .describe(
        '`-createdAt` (newest first) when absent. With a `cursor`, it may be left out, and must match the cursor if given. The order is insertion order, so Orders placed within moments of each other may show `createdAt` slightly out of order. Oldest first may miss an Order committed while paging.',
      ),
  })
  .superRefine(({ cursor, sort }, context) => {
    if (
      cursor !== undefined &&
      sort !== undefined &&
      orderSortDirection[sort] !== cursor.dir
    ) {
      context.addIssue({
        code: 'custom',
        message: 'sort does not match the direction of the cursor',
        path: ['sort'],
      });
    }
  });
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;

/** `GET /api/v1/orders`: one page of Orders. */
export const orderPageSchema = z.object({
  items: z.array(orderSchema),
  nextCursor: z
    .string()
    .nullable()
    .describe('The `cursor` of the next page; `null` on the last page.'),
});
export type OrderPage = z.infer<typeof orderPageSchema>;
