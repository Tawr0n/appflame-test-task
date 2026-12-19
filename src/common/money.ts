import { z } from 'zod';

/** The currencies the service accepts. Only `UAH` for now. */
export const Currency = {
  UAH: 'UAH',
} as const;
export type Currency = (typeof Currency)[keyof typeof Currency];

/** An amount in integer minor units (kopiykas for `UAH`). */
export const moneySchema = z.object({
  amount: z.int(),
  currency: z.enum(Currency),
});
export type Money = z.infer<typeof moneySchema>;
