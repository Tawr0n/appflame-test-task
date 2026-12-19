import { STATUS_CODES } from 'node:http';
import { z } from 'zod';

/** The media type of every error response (RFC 9457 §3). */
export const PROBLEM_JSON_MEDIA_TYPE = 'application/problem+json';

/**
 * RFC 9457 Problem Details body, sent as `application/problem+json`. The
 * schema documents error responses in OpenAPI; it is not parsed at runtime.
 * It is loose because RFC 9457 lets a problem carry extension members.
 */
export const problemDetailsSchema = z.looseObject({
  type: z.string(),
  title: z.string(),
  status: z.int(),
  detail: z.string(),
  instance: z.string(),
});
export type ProblemDetails = z.infer<typeof problemDetailsSchema>;

/**
 * Base of every problem `type`. `.example` is reserved (RFC 2606), so the
 * URIs stay stable identifiers that no one else can ever own.
 */
const PROBLEM_TYPE_BASE = 'https://orders.example/problems/';

/** `404` → `https://orders.example/problems/not-found`. */
export function problemType(status: number): string {
  return problemTypeFor(
    statusTitle(status)
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/g, '-'),
  );
}

/** `unknown-products` → `https://orders.example/problems/unknown-products`. */
export function problemTypeFor(slug: string): string {
  return `${PROBLEM_TYPE_BASE}${slug}`;
}

export function statusTitle(status: number): string {
  return STATUS_CODES[status] ?? 'Unknown Error';
}
