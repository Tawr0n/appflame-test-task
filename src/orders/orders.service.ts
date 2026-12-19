import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Role } from '../auth/role.js';
import { lineTotal, orderTotal } from './domain/totals.js';
import type { Order, PlaceOrderBody } from './orders.schemas.js';
import {
  type NewOrderItem,
  type OrderRow,
  OrdersRepository,
} from './orders.repository.js';
import { UnknownProductsException } from './unknown-products.exception.js';

@Injectable()
export class OrdersService {
  constructor(private readonly orders: OrdersRepository) {}

  /**
   * Places a Pending Order for `customer`. Prices and names are snapshots
   * taken from the Catalog; the request carries only Products and
   * quantities.
   */
  async place(customer: AuthUser, body: PlaceOrderBody): Promise<Order> {
    const products = new Map(
      (
        await this.orders.findProducts(body.items.map((item) => item.productId))
      ).map((product) => [product.id, product]),
    );

    const unknownProductIds = body.items
      .map((item) => item.productId)
      .filter((id) => !products.has(id));
    if (unknownProductIds.length > 0) {
      throw new UnknownProductsException(unknownProductIds);
    }

    const items: NewOrderItem[] = body.items.map(({ productId, quantity }) => {
      const product = products.get(productId);
      if (product === undefined) {
        // Unreachable: every unknown id was reported above.
        throw new Error(`Product ${productId} vanished from the Catalog`);
      }
      return {
        productId,
        productName: product.name,
        quantity,
        unitPrice: product.price,
        currency: product.currency,
      };
    });

    const [first, ...rest] = items.map((item) => lineTotalOf(item));
    if (first === undefined) {
      throw new Error('An Order needs at least one Order Item');
    }
    const total = orderTotal([first, ...rest]);

    const row = await this.orders.create(
      {
        customerId: customer.id,
        total: total.amount,
        currency: total.currency,
      },
      items,
    );
    return toOrder(row);
  }

  /**
   * One Order. A Customer sees only their own: another Customer's Order is
   * `404`, as if it did not exist, so ids of others cannot be probed.
   */
  async get(caller: AuthUser, id: string): Promise<Order> {
    const row = await this.orders.findById(id);
    if (
      row === undefined ||
      (caller.role === Role.Customer && row.customerId !== caller.id)
    ) {
      throw new NotFoundException(`Order ${id} was not found.`);
    }
    return toOrder(row);
  }
}

function lineTotalOf(
  item: Pick<NewOrderItem, 'unitPrice' | 'currency' | 'quantity'>,
) {
  return lineTotal(
    { amount: item.unitPrice, currency: item.currency },
    item.quantity,
  );
}

function toOrder(row: OrderRow): Order {
  return {
    id: row.id,
    customerId: row.customerId,
    status: row.status,
    items: row.items.map((item) => ({
      productId: item.productId,
      productName: item.productName,
      quantity: item.quantity,
      unitPrice: { amount: item.unitPrice, currency: item.currency },
      lineTotal: lineTotalOf(item),
    })),
    total: { amount: row.total, currency: row.currency },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
    shippedAt: row.shippedAt?.toISOString() ?? null,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancelledBy: row.cancelledBy,
  };
}
