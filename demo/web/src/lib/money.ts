import type { Product } from '../api/client';

/** Amounts are in minor units: 6000 is 60 UAH. */
export function formatMoney({ amount, currency }: Product['price']): string {
  return new Intl.NumberFormat('uk-UA', { style: 'currency', currency }).format(
    amount / 100,
  );
}
