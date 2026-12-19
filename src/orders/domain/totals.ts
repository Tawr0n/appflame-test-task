import type { Money } from '../../common/money.js';

/** The price of one Order Item: its unit price times its quantity. */
export function itemTotal(unitPrice: Money, quantity: number): Money {
  return { amount: unitPrice.amount * quantity, currency: unitPrice.currency };
}

/**
 * The Order total: the sum of its Order Item totals. An Order has at least
 * one Order Item; the request schema guarantees it, and this refuses
 * otherwise. `Currency` has one value for now; a second one needs a
 * currency check here.
 */
export function orderTotal(itemTotals: readonly Money[]): Money {
  const [first, ...rest] = itemTotals;
  if (first === undefined) {
    throw new Error('An Order needs at least one Order Item');
  }
  return {
    amount: rest.reduce((sum, item) => sum + item.amount, first.amount),
    currency: first.currency,
  };
}
