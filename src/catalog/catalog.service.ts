import { Inject, Injectable } from '@nestjs/common';
import { asc } from 'drizzle-orm';
import { type Database, DB } from '../db/db.module.js';
import { products } from '../db/schema.js';
import type { Product } from './catalog.schemas.js';

@Injectable()
export class CatalogService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Every Product, ordered by id so the list is stable. */
  async list(): Promise<Product[]> {
    const rows = await this.db
      .select()
      .from(products)
      .orderBy(asc(products.id));
    return rows.map(({ id, name, price, currency }) => ({
      id,
      name,
      price: { amount: price, currency },
    }));
  }
}
