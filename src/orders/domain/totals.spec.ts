import { describe, expect, it } from 'vitest';
import { lineTotal, orderTotal } from './totals.js';

describe('lineTotal', () => {
  it('multiplies the Order Item unit price by its quantity', () => {
    expect(lineTotal({ amount: 6000, currency: 'UAH' }, 3)).toEqual({
      amount: 18_000,
      currency: 'UAH',
    });
  });

  it('is the unit price for a quantity of 1', () => {
    expect(lineTotal({ amount: 89_000, currency: 'UAH' }, 1)).toEqual({
      amount: 89_000,
      currency: 'UAH',
    });
  });
});

describe('orderTotal', () => {
  it('sums the line totals of the Order Items', () => {
    expect(
      orderTotal([
        { amount: 12_000, currency: 'UAH' },
        { amount: 21_000, currency: 'UAH' },
        { amount: 89_000, currency: 'UAH' },
      ]),
    ).toEqual({ amount: 122_000, currency: 'UAH' });
  });

  it('is the line total of an Order with one Order Item', () => {
    expect(orderTotal([{ amount: 8500, currency: 'UAH' }])).toEqual({
      amount: 8500,
      currency: 'UAH',
    });
  });
});
