import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { Role } from '../auth/role.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { type Money, toMoney } from '../common/money.js';
import { CancelledBy } from './domain/order-status.js';
import { itemTotal, orderTotal } from './domain/totals.js';
import { decideTransition, OrderAction } from './domain/transitions.js';
import type { Order, PlaceOrderBody } from './orders.schemas.js';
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
    return toOrder(await this.findVisible(caller, id));
  }

  /**
   * Applies `action` to an Order, in the order ADR 0004 sets: load it
   * (`404`), ask the transition table (`409` / `403`), then change the
   * status only if it is still the one read (`409` if not).
   */
  async act(caller: AuthUser, id: string, action: OrderAction): Promise<Order> {
    const row = await this.findVisible(caller, id);

    const decision = decideTransition(row.status, action, caller.role);
    if (decision.outcome === 'not-allowed') {
      throw new ConflictException(
        `An Order that is ${row.status} cannot ${action}.`,
      );
    }
    if (decision.outcome === 'forbidden') {
      throw new ForbiddenException(
        `Your role does not allow ${action} on a ${row.status} Order.`,
      );
    }

    const updated = await this.orders.changeStatus(id, {
      from: row.status,
      to: decision.to,
      ...(action === OrderAction.Cancel && {
        cancelledBy: CANCELLED_BY[caller.role],
      }),
    });
    if (updated === undefined) {
      throw new ConflictException(
        `The Order changed status while ${action} was in progress.`,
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
}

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
