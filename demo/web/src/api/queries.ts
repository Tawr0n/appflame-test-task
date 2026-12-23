import { infiniteQueryOptions, queryOptions } from '@tanstack/react-query';
import { api, unwrap, type Order } from './client';
import { fetchMe } from './session';

/** Small, so that a handful of Orders is enough to show pagination. */
const ORDERS_PAGE_SIZE = 5;

/** Every query of the app, with its key: invalidate by these, not by hand. */
export const queries = {
  me: () => queryOptions({ queryKey: ['me'], queryFn: fetchMe }),
  products: () =>
    queryOptions({
      queryKey: ['products'],
      queryFn: async () => unwrap(await api.GET('/api/v1/products')).items,
    }),
  /** The prefix of every Orders list, whatever its filter. */
  allOrders: () => ['orders'] as const,
  orders: (status: Order['status'] | null) =>
    infiniteQueryOptions({
      queryKey: [...queries.allOrders(), { status }] as const,
      queryFn: async ({ pageParam }) =>
        unwrap(
          await api.GET('/api/v1/orders', {
            params: {
              query: {
                limit: ORDERS_PAGE_SIZE,
                // The cursor does not hold the filter: send it every time.
                ...(status !== null && { status: [status] }),
                ...(pageParam !== null && { cursor: pageParam }),
              },
            },
          }),
        ),
      initialPageParam: null as string | null,
      getNextPageParam: (page) => page.nextCursor,
      select: ({ pages }) => pages.flatMap((page) => page.items),
      // Shows what the other role did in another window.
      refetchInterval: 3000,
    }),
};
