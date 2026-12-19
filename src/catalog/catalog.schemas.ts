import { z } from 'zod';
import { moneySchema } from '../common/money.js';

export const productSchema = z.object({
  id: z.string(),
  name: z.string(),
  price: moneySchema,
});
export type Product = z.infer<typeof productSchema>;

/** `GET /api/v1/products`: the whole Catalog, unpaginated. */
export const productListSchema = z.object({
  items: z.array(productSchema),
});
export type ProductList = z.infer<typeof productListSchema>;
