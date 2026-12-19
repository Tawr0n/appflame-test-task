import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { type Database, DB } from '../db/db.module.js';
import { orderItems, orders } from '../db/schema.js';
import type { CancelledBy, OrderStatus } from './domain/order-status.js';
import type { TargetStatus } from './domain/transitions.js';

export type OrderItemRow = typeof orderItems.$inferSelect;
export type OrderRow = typeof orders.$inferSelect & { items: OrderItemRow[] };

/** An Order row without its Order Items, as `RETURNING *` gives it. */
export type OrderOnlyRow = typeof orders.$inferSelect;

/** The column that records when an Order reached each status. */
const REACHED_AT = {
  paid: 'paidAt',
  shipped: 'shippedAt',
  delivered: 'deliveredAt',
  cancelled: 'cancelledAt',
} as const satisfies Record<TargetStatus, keyof OrderOnlyRow>;

export interface StatusChange {
  /** The status the caller read; the change applies only if it still holds. */
  from: OrderStatus;
  to: TargetStatus;
  /** Set only when cancelling. */
  cancelledBy?: CancelledBy;
}

export type NewOrder = Pick<
  typeof orders.$inferInsert,
  'customerId' | 'total' | 'currency'
>;
export type NewOrderItem = Omit<
  typeof orderItems.$inferInsert,
  'id' | 'orderId'
>;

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
   * Moves an Order from `change.from` to `change.to` with one conditional
   * `UPDATE` (compare-and-set, ADR 0004): no transaction, no `FOR UPDATE`.
   * `undefined` means the Order was no longer in `change.from`, so a
   * concurrent transition won. Returns the Order row without its Order Items.
   */
  async changeStatus(
    id: string,
    { from, to, cancelledBy }: StatusChange,
  ): Promise<OrderOnlyRow | undefined> {
    const now = sql`now()`;
    const [updated] = await this.db
      .update(orders)
      .set({
        status: to,
        [REACHED_AT[to]]: now,
        updatedAt: now,
        ...(cancelledBy === undefined ? {} : { cancelledBy }),
      })
      .where(and(eq(orders.id, id), eq(orders.status, from)))
      .returning();
    return updated;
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
