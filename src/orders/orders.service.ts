import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Role } from '../auth/role.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { encodeCursor } from '../common/cursor.js';
import { type Money, toMoney } from '../common/money.js';
import { CancelledBy, OrderStatus } from './domain/order-status.js';
import { itemTotal, orderTotal } from './domain/totals.js';
import { decideTransition, OrderAction } from './domain/transitions.js';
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
  type StatusChange,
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

  /** One Order, if the caller may see it (see `findVisible`). */
  async get(caller: AuthUser, id: string): Promise<Order> {
    return toOrder(await this.findVisible(caller, id));
  }

  /**
   * Applies `action` to an Order, in the order ADR 0004 sets: load it
   * (`404`), ask the transition table (`409` / `403`), then change the
   * status only if it is still the one read (`409` if not).
   */
  async transition(
    caller: AuthUser,
    id: string,
    action: OrderAction,
  ): Promise<Order> {
    const row = await this.findVisible(caller, id);

    const status = STATUS_NAME[row.status];
    const done = ACTION_DONE[action];
    const decision = decideTransition(row.status, action, caller.role);
    if (decision.outcome === 'not-allowed') {
      throw new ConflictException(`A ${status} Order cannot be ${done}.`);
    }
    if (decision.outcome === 'forbidden') {
      throw new ForbiddenException(
        `Your role does not allow a ${status} Order to be ${done}.`,
      );
    }

    const change: StatusChange =
      decision.to === OrderStatus.Cancelled
        ? {
            from: row.status,
            to: decision.to,
            cancelledBy: CANCELLED_BY[caller.role],
          }
        : { from: row.status, to: decision.to };
    const updated = await this.orders.changeStatus(id, change);
    if (updated === undefined) {
      throw new ConflictException(
        `The Order changed status before it could be ${done}.`,
      );
    }
    // Order Items are immutable once placed, so those read above are current.
    return toOrder({ ...updated, items: row.items });
  }

  /**
   * One Order the caller may see. A Customer sees only their own: another
   * Customer's Order is `404`, as if it did not exist, so ids of others
   * cannot be probed.
   */
  private async findVisible(caller: AuthUser, id: string): Promise<OrderRow> {
    const row = await this.orders.findById(id);
    if (
      row === undefined ||
      (caller.role === Role.Customer && row.customerId !== caller.id)
    ) {
      throw new NotFoundException(`Order ${id} was not found.`);
    }
    return row;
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

/** Each status as GLOSSARY.md writes it, for Problem Details `detail`. */
const STATUS_NAME = {
  [OrderStatus.Pending]: 'Pending',
  [OrderStatus.Paid]: 'Paid',
  [OrderStatus.Shipped]: 'Shipped',
  [OrderStatus.Delivered]: 'Delivered',
  [OrderStatus.Cancelled]: 'Cancelled',
} as const satisfies Record<OrderStatus, string>;

/** What each action does to an Order, as in "cannot be paid". */
const ACTION_DONE = {
  [OrderAction.Pay]: 'paid',
  [OrderAction.Ship]: 'shipped',
  [OrderAction.Deliver]: 'delivered',
  [OrderAction.Cancel]: 'cancelled',
} as const satisfies Record<OrderAction, string>;

/** Who cancelled, from the caller's role. */
const CANCELLED_BY = {
  [Role.Customer]: CancelledBy.Customer,
  [Role.Staff]: CancelledBy.Staff,
} as const satisfies Record<Role, CancelledBy>;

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
