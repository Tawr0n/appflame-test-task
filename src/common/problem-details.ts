import { STATUS_CODES } from 'node:http';

/** RFC 9457 Problem Details body. */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
}

/**
 * Base of every problem `type`. `.example` is reserved (RFC 2606), so the
 * URIs stay stable identifiers that no one else can ever own.
 */
const PROBLEM_TYPE_BASE = 'https://orders.example/problems/';

/** `404` → `https://orders.example/problems/not-found`. */
export function problemType(status: number): string {
  const slug = statusTitle(status)
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-');
  return `${PROBLEM_TYPE_BASE}${slug}`;
}

export function statusTitle(status: number): string {
  return STATUS_CODES[status] ?? 'Unknown Error';
}
