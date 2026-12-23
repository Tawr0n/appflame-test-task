import type { Order } from '../api/client';

export const STATUS_LABEL = {
  pending: 'Pending',
  paid: 'Paid',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
} as const satisfies Record<Order['status'], string>;

export const STATUSES = Object.keys(STATUS_LABEL) as Order['status'][];
