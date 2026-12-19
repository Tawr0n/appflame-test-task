import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, inArray, lt, type SQL } from 'drizzle-orm';
import { SortDirection } from '../common/cursor.js';
import { type Database, DB } from '../db/db.module.js';
import { orderItems, orders } from '../db/schema.js';
import type { OrderStatus } from './domain/order-status.js';

export type OrderItemRow = typeof orderItems.$inferSelect;
export type OrderRow = typeof orders.$inferSelect & { items: OrderItemRow[] };

export type NewOrder = Pick<
  typeof orders.$inferInsert,
  'customerId' | 'total' | 'currency'
>;
export type NewOrderItem = Omit<
  typeof orderItems.$inferInsert,
  'id' | 'orderId'
>;

export interface OrderFilter {
  customerId?: string | undefined;
  /** Any of these statuses. */
  status?: readonly OrderStatus[] | undefined;
}

/** Which slice of the `id` keyset to read. */
export interface KeysetRange {
  direction: SortDirection;
  /** Read past this `id`; from the start when absent. */
  afterId?: string | undefined;
  limit: number;
}

/** Storage of Orders and their Order Items. Holds SQL, not rules. */
@Injectable()
export class OrdersRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Inserts an Order with its Order Items in one transaction. */
  async create(
    order: NewOrder,
    items: readonly NewOrderItem[],
  ): Promise<OrderRow> {
    return this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(orders)
        .values(order)
        .returning({ id: orders.id });
      if (created === undefined) {
        throw new Error('INSERT INTO orders returned no row');
      }
      await tx
        .insert(orderItems)
        .values(items.map((item) => ({ ...item, orderId: created.id })));

      const row = await findOrder(tx, created.id);
      if (row === undefined) {
        throw new Error(`Order ${created.id} vanished inside its transaction`);
      }
      return row;
    });
  }

  async findById(id: string): Promise<OrderRow | undefined> {
    return findOrder(this.db, id);
  }

  /**
   * Up to `range.limit` Orders matching `filter`, in `id` order (UUIDv7, so
   * creation order), after `range.afterId`.
   */
  async list(filter: OrderFilter, range: KeysetRange): Promise<OrderRow[]> {
    const descending = range.direction === SortDirection.Desc;
    const conditions: SQL[] = [];
    if (filter.customerId !== undefined) {
      conditions.push(eq(orders.customerId, filter.customerId));
    }
    if (filter.status !== undefined) {
      conditions.push(inArray(orders.status, filter.status));
    }
    if (range.afterId !== undefined) {
      conditions.push(
        descending
          ? lt(orders.id, range.afterId)
          : gt(orders.id, range.afterId),
      );
    }
    return this.db.query.orders.findMany({
      where: and(...conditions),
      orderBy: [descending ? desc(orders.id) : asc(orders.id)],
      limit: range.limit,
      with: { items: { orderBy: [asc(orderItems.id)] } },
    });
  }
}

/** One Order with its Order Items in the order they were placed. */
function findOrder(
  db: Pick<Database, 'query'>,
  id: string,
): Promise<OrderRow | undefined> {
  return db.query.orders.findFirst({
    where: eq(orders.id, id),
    with: { items: { orderBy: [asc(orderItems.id)] } },
  });
}
