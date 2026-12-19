import { Inject, Injectable } from '@nestjs/common';
import { asc, inArray } from 'drizzle-orm';
import { toMoney } from '../common/money.js';
import { type Database, DB } from '../db/db.module.js';
import { products } from '../db/schema.js';
import type { Product } from './catalog.schemas.js';

type ProductRow = typeof products.$inferSelect;

@Injectable()
export class CatalogService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Every Product, ordered by id so the list is stable. */
  async list(): Promise<Product[]> {
    const rows = await this.db
      .select()
      .from(products)
      .orderBy(asc(products.id));
    return rows.map(toProduct);
  }

  /** The Products among `ids` that are in the Catalog, in no set order. */
  async findByIds(ids: readonly string[]): Promise<Product[]> {
    const rows = await this.db
      .select()
      .from(products)
      .where(inArray(products.id, [...ids]));
    return rows.map(toProduct);
  }
}

function toProduct({ id, name, price, currency }: ProductRow): Product {
  return { id, name, price: toMoney(price, currency) };
}
