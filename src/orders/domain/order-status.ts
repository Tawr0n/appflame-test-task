/** Where an Order is in its lifecycle. Every Order starts Pending. */
export const OrderStatus = {
  Pending: 'pending',
  Paid: 'paid',
  Shipped: 'shipped',
  Delivered: 'delivered',
  Cancelled: 'cancelled',
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

/** Who cancelled an Order; taken from the caller's role. */
export const CancelledBy = {
  Customer: 'customer',
  Staff: 'staff',
} as const;
export type CancelledBy = (typeof CancelledBy)[keyof typeof CancelledBy];
