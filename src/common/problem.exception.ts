import { HttpException } from '@nestjs/common';

export interface ProblemOptions {
  /** The last segment of the problem `type` URI, such as `unknown-products`. */
  slug: string;
  title: string;
  status: number;
  detail: string;
  /** RFC 9457 extension members, sent next to the standard ones. */
  extensions?: Record<string, unknown>;
}

/**
 * An error with its own problem `type`, for a case a client branches on.
 * Other errors get a `type` derived from their status.
 */
export class ProblemException extends HttpException {
  readonly slug: string;
  readonly title: string;
  readonly extensions: Record<string, unknown>;

  constructor({
    slug,
    title,
    status,
    detail,
    extensions = {},
  }: ProblemOptions) {
    super(detail, status);
    this.slug = slug;
    this.title = title;
    this.extensions = extensions;
  }
}
