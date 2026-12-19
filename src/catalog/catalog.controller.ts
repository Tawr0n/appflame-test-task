import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import { type ProductList, productListSchema } from './catalog.schemas.js';
import { CatalogService } from './catalog.service.js';

/** The read-only Catalog, open to every authenticated caller. */
@Controller('products')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @ApiOkResponse({
    description: 'The whole Catalog, ordered by id.',
    standardSchema: productListSchema,
  })
  async list(): Promise<ProductList> {
    return { items: await this.catalog.list() };
  }
}
