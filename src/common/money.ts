import { z } from 'zod';

/** The currencies the service accepts. Only `UAH` for now. */
export const Currency = {
  UAH: 'UAH',
} as const;
export type Currency = (typeof Currency)[keyof typeof Currency];

/**
 * An amount in integer minor units (kopiykas for `UAH`). Never negative: the
 * domain has no discounts or refunds. Zero is a valid amount; whether a price
 * may be zero is a Catalog rule, not a Money one. The upper bound is
 * `Number.MAX_SAFE_INTEGER`, the most a JSON number and the `bigint`
 * (`mode: 'number'`) column hold exactly. Responses are not parsed at
 * runtime, so the database enforces the lower bound as well.
 */
export const moneySchema = z.object({
  amount: z.int().nonnegative(),
  currency: z.enum(Currency),
});
export type Money = z.infer<typeof moneySchema>;

/** Money from the amount and currency columns it is stored in. */
export function toMoney(amount: number, currency: Currency): Money {
  return { amount, currency };
}
