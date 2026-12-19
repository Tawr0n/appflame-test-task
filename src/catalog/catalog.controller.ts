import { Controller, Get } from '@nestjs/common';
import type { ProductList } from './catalog.schemas.js';
import { CatalogService } from './catalog.service.js';

/** The read-only Catalog, open to every authenticated caller. */
@Controller('products')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  async list(): Promise<ProductList> {
    return { items: await this.catalog.list() };
  }
}
