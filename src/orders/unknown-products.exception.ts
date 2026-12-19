import { HttpStatus } from '@nestjs/common';
import { ProblemException } from '../common/problem.exception.js';

/** Some Products in a new Order are not in the Catalog. */
export class UnknownProductsException extends ProblemException {
  constructor(unknownProductIds: readonly string[]) {
    super({
      slug: 'unknown-products',
      title: 'Unknown Products',
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      detail: 'Some Products are not in the Catalog.',
      extensions: { unknownProductIds },
    });
  }
}
