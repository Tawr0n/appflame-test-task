import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Role } from '../auth/role.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { encodeCursor } from '../common/cursor.js';
import { type Money, toMoney } from '../common/money.js';
import { itemTotal, orderTotal } from './domain/totals.js';
import {
  type ListOrdersQuery,
  type Order,
  type OrderPage,
  OrderSort,
  orderSortDirection,
  type PlaceOrderBody,
} from './orders.schemas.js';
import {
  type NewOrderItem,
  type OrderRow,
  OrdersRepository,
} from './orders.repository.js';
import { UnknownProductsException } from './unknown-products.exception.js';

@Injectable()
export class OrdersService {
  constructor(
    private readonly orders: OrdersRepository,
    private readonly catalog: CatalogService,
  ) {}

  /**
   * Places a Pending Order for `customer`. Prices and names are snapshots
   * taken from the Catalog; the request carries only Products and
   * quantities.
   */
  async place(customer: AuthUser, body: PlaceOrderBody): Promise<Order> {
    const products = new Map(
      (
        await this.catalog.findByIds(body.items.map((item) => item.productId))
      ).map((product) => [product.id, product]),
    );

    const items: NewOrderItem[] = [];
    const unknownProductIds: string[] = [];
    for (const { productId, quantity } of body.items) {
      const product = products.get(productId);
      if (product === undefined) {
        unknownProductIds.push(productId);
        continue;
      }
      items.push({
        productId,
        productName: product.name,
        quantity,
        unitPrice: product.price.amount,
        currency: product.price.currency,
      });
    }
    if (unknownProductIds.length > 0) {
      throw new UnknownProductsException(unknownProductIds);
    }

    const total = orderTotal(items.map(itemTotalOf));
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

  /**
   * A page of Orders. A Customer is always scoped to their own, and asking
   * for another Customer's is `403`: the filter is visible in the request,
   * so there is nothing to hide, unlike a single Order's id.
   */
  async list(caller: AuthUser, query: ListOrdersQuery): Promise<OrderPage> {
    let { customerId } = query;
    if (caller.role === Role.Customer) {
      if (customerId !== undefined && customerId !== caller.id) {
        throw new ForbiddenException(
          "A Customer cannot list another Customer's Orders.",
        );
      }
      customerId = caller.id;
    }
    // The schema has already refused a `sort` that contradicts the cursor.
    const direction =
      query.cursor?.dir ??
      orderSortDirection[query.sort ?? OrderSort.NewestFirst];
    // One extra row says whether another page follows, so the last page
    // has `nextCursor: null` even when it is full.
    const rows = await this.orders.list(
      { customerId, status: query.status },
      { direction, afterId: query.cursor?.id, limit: query.limit + 1 },
    );
    const items = rows.slice(0, query.limit).map(toOrder);
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        rows.length > query.limit && last !== undefined
          ? encodeCursor({ id: last.id, dir: direction })
          : null,
    };
  }
}

/** The total of a stored Order Item, from its unit price snapshot. */
function itemTotalOf(
  item: Pick<NewOrderItem, 'unitPrice' | 'currency' | 'quantity'>,
): Money {
  return itemTotal(toMoney(item.unitPrice, item.currency), item.quantity);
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
      unitPrice: toMoney(item.unitPrice, item.currency),
      lineTotal: itemTotalOf(item),
    })),
    total: toMoney(row.total, row.currency),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    paidAt: row.paidAt?.toISOString() ?? null,
    shippedAt: row.shippedAt?.toISOString() ?? null,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cancelledBy: row.cancelledBy,
  };
}
