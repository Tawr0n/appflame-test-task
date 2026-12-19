import { z } from 'zod';
import { moneySchema } from '../common/money.js';
import { CancelledBy, OrderStatus } from './domain/order-status.js';

const MAX_ORDER_ITEMS = 50;
const MAX_QUANTITY = 99;

const placeOrderItemSchema = z.strictObject({
  // Opaque: Products belong to the monolith. Whether it exists is checked
  // by the service, which reports `unknownProductIds`.
  productId: z.string().min(1).max(64),
  quantity: z.int().min(1).max(MAX_QUANTITY),
});

/**
 * `POST /api/v1/orders`: what a Customer asks for. The server sets prices,
 * so an unknown field such as `unitPrice` is rejected, not ignored.
 */
export const placeOrderBodySchema = z.strictObject({
  items: z
    .array(placeOrderItemSchema)
    .min(1)
    .max(MAX_ORDER_ITEMS)
    // The service never merges lines: a repeated Product is an error,
    // reported on the repeat.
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
});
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
