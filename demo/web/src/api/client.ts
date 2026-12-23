import createClient from 'openapi-fetch';
import type { paths } from './schema';

/** What nginx requires on every write, against CSRF. */
export const CSRF_HEADERS = { 'X-Requested-With': 'fetch' };

// No token here: the browser sends its session cookie, and nginx swaps it
// for the identity token.
export const api = createClient<paths>({ headers: CSRF_HEADERS });

export type Order =
  paths['/api/v1/orders/{id}']['get']['responses'][200]['content']['application/json'];
export type Product =
  paths['/api/v1/products']['get']['responses'][200]['content']['application/json']['items'][number];
export type OrderAction = 'pay' | 'ship' | 'deliver' | 'cancel';

/** A failed request. `detail` comes from the RFC 9457 body if there is one. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, body: unknown) {
    super(detailOf(body) ?? `HTTP ${String(status)}`);
    this.status = status;
  }
}

function detailOf(body: unknown): string | undefined {
  return typeof body === 'object' &&
    body !== null &&
    'detail' in body &&
    typeof body.detail === 'string'
    ? body.detail
    : undefined;
}

/** The data of a successful response; throws `ApiError` for any other. */
export function unwrap<T>(result: {
  data?: T;
  error?: unknown;
  response: Response;
}): T {
  if (result.data === undefined) {
    throw new ApiError(result.response.status, result.error);
  }
  return result.data;
}

export async function changeOrder(
  id: string,
  action: OrderAction,
): Promise<Order> {
  const init = { params: { path: { id } } };
  switch (action) {
    case 'pay':
      return unwrap(await api.POST('/api/v1/orders/{id}/pay', init));
    case 'ship':
      return unwrap(await api.POST('/api/v1/orders/{id}/ship', init));
    case 'deliver':
      return unwrap(await api.POST('/api/v1/orders/{id}/deliver', init));
    case 'cancel':
      return unwrap(await api.POST('/api/v1/orders/{id}/cancel', init));
  }
}
