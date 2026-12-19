import { describe, expect, it } from 'vitest';
import { itemTotal, orderTotal } from './totals.js';

describe('itemTotal', () => {
  it('multiplies the Order Item unit price by its quantity', () => {
    expect(itemTotal({ amount: 6000, currency: 'UAH' }, 3)).toEqual({
      amount: 18_000,
      currency: 'UAH',
    });
  });

  it('is the unit price for a quantity of 1', () => {
    expect(itemTotal({ amount: 89_000, currency: 'UAH' }, 1)).toEqual({
      amount: 89_000,
      currency: 'UAH',
    });
  });
});

describe('orderTotal', () => {
  it('sums the totals of the Order Items', () => {
    expect(
      orderTotal([
        { amount: 12_000, currency: 'UAH' },
        { amount: 21_000, currency: 'UAH' },
        { amount: 89_000, currency: 'UAH' },
      ]),
    ).toEqual({ amount: 122_000, currency: 'UAH' });
  });

  it('is the Order Item total of an Order with one Order Item', () => {
    expect(orderTotal([{ amount: 8500, currency: 'UAH' }])).toEqual({
      amount: 8500,
      currency: 'UAH',
    });
  });

  it('refuses an Order without Order Items', () => {
    expect(() => orderTotal([])).toThrow(
      'An Order needs at least one Order Item',
    );
  });
});
