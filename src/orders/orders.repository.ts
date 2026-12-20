import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  lt,
  type SQL,
  sql,
} from 'drizzle-orm';
import { unionAll } from 'drizzle-orm/pg-core';
import { SortDirection } from '../common/cursor.js';
import { type Database, DB } from '../db/db.module.js';
import { orderItems, orders } from '../db/schema.js';
import { type CancelledBy, OrderStatus } from './domain/order-status.js';
import type { TargetStatus } from './domain/transitions.js';

export type OrderItemRow = typeof orderItems.$inferSelect;
/** An `orders` row on its own, without Order Items, as `RETURNING *` gives it. */
export type OrderRecord = typeof orders.$inferSelect;
export type OrderRow = OrderRecord & { items: OrderItemRow[] };

/** The column that records when an Order reached each status. */
const REACHED_AT = {
  paid: 'paidAt',
  shipped: 'shippedAt',
  delivered: 'deliveredAt',
  cancelled: 'cancelledAt',
} as const satisfies Record<TargetStatus, keyof OrderRecord>;

/**
 * A status change. `from` is the status the caller read; the change
 * applies only if it still holds. Only a cancel records who cancelled.
 */
export type StatusChange =
  | {
      from: OrderStatus;
      to: Exclude<TargetStatus, typeof OrderStatus.Cancelled>;
    }
  | {
      from: OrderStatus;
      to: typeof OrderStatus.Cancelled;
      cancelledBy: CancelledBy;
    };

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
   * insertion order), after `range.afterId`.
   *
   * Not gap-free under concurrent writes when ascending: `id` is taken at
   * insert but seen at commit, and UUIDv7 is monotonic only within one
   * connection, so an Order committed late with an `id` just below the
   * cursor is never read by the next page.
   */
  async list(filter: OrderFilter, range: KeysetRange): Promise<OrderRow[]> {
    const descending = range.direction === SortDirection.Desc;
    const byId = descending ? desc(orders.id) : asc(orders.id);
    let conditions: SQL[] = [];
    if (filter.customerId !== undefined) {
      conditions.push(eq(orders.customerId, filter.customerId));
    }
    if (range.afterId !== undefined) {
      conditions.push(
        descending
          ? lt(orders.id, range.afterId)
          : gt(orders.id, range.afterId),
      );
    }
    const [first, second, ...rest] = [...new Set(filter.status)];
    if (first !== undefined && second !== undefined) {
      // `status IN (...)` cannot read `orders_status_id_idx` in `id` order,
      // so each page would sort every matching row. One short range scan
      // per status, merged, keeps a page as cheap as `limit`.
      const scan = (status: OrderStatus) =>
        this.db
          .select({ id: orders.id })
          .from(orders)
          .where(and(eq(orders.status, status), ...conditions))
          .orderBy(byId)
          .limit(range.limit);
      const candidates = await unionAll(
        scan(first),
        scan(second),
        ...rest.map(scan),
      );
      conditions = [
        inArray(
          orders.id,
          candidates.map(({ id }) => id),
        ),
      ];
    } else if (first !== undefined) {
      conditions.push(eq(orders.status, first));
    }
    return this.db.query.orders.findMany({
      where: and(...conditions),
      orderBy: [byId],
      limit: range.limit,
      with: { items: { orderBy: [asc(orderItems.id)] } },
    });
  }

  /**
   * Moves an Order from `change.from` to `change.to` with one conditional
   * `UPDATE` (compare-and-set, ADR 0004): no transaction, no `FOR UPDATE`.
   * `undefined` means the Order was no longer in `change.from`, so a
   * concurrent transition won. Returns the Order row without its Order Items.
   */
  async changeStatus(
    id: string,
    change: StatusChange,
  ): Promise<OrderRecord | undefined> {
    const now = sql`now()`;
    const [updated] = await this.db
      .update(orders)
      .set({
        status: change.to,
        [REACHED_AT[change.to]]: now,
        updatedAt: now,
        ...(change.to === OrderStatus.Cancelled && {
          cancelledBy: change.cancelledBy,
        }),
      })
      .where(and(eq(orders.id, id), eq(orders.status, change.from)))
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
