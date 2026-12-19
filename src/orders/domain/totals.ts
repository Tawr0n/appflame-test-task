import type { Money } from '../../common/money.js';

/** The price of one Order Item: its unit price times its quantity. */
export function lineTotal(unitPrice: Money, quantity: number): Money {
  return { amount: unitPrice.amount * quantity, currency: unitPrice.currency };
}

/**
 * The Order total: the sum of its line totals. An Order has at least one
 * Order Item, so the type asks for at least one line. `Currency` has one
 * value for now; a second one needs a currency check here.
 */
export function orderTotal(lineTotals: readonly [Money, ...Money[]]): Money {
  const [first, ...rest] = lineTotals;
  return {
    amount: rest.reduce((sum, line) => sum + line.amount, first.amount),
    currency: first.currency,
  };
}
