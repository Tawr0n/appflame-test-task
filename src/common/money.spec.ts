import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { Currency, moneySchema } from './money.js';

describe('moneySchema', () => {
  it.each([0, 6000, Number.MAX_SAFE_INTEGER])('accepts %d', (amount) => {
    expect(
      moneySchema.safeParse({ amount, currency: Currency.UAH }).success,
    ).toBe(true);
  });

  it.each([-1, Number.MAX_SAFE_INTEGER + 1, 0.5])('rejects %d', (amount) => {
    expect(
      moneySchema.safeParse({ amount, currency: Currency.UAH }).success,
    ).toBe(false);
  });

  it('publishes the bounds in the contract', () => {
    const contract = z.toJSONSchema(moneySchema, { target: 'openapi-3.0' });

    expect(contract.properties?.amount).toEqual({
      type: 'integer',
      minimum: 0,
      maximum: Number.MAX_SAFE_INTEGER,
    });
  });
});
