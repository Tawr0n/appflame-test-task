import { Inject, Injectable } from '@nestjs/common';
import { asc, eq, inArray } from 'drizzle-orm';
import { type Database, DB } from '../db/db.module.js';
import { orderItems, orders, products } from '../db/schema.js';

export type ProductRow = typeof products.$inferSelect;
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

/** Storage of Orders and their Order Items. Holds SQL, not rules. */
@Injectable()
export class OrdersRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** The Products among `ids` that exist in the Catalog. */
  async findProducts(ids: readonly string[]): Promise<ProductRow[]> {
    return this.db
      .select()
      .from(products)
      .where(inArray(products.id, [...ids]));
  }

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
