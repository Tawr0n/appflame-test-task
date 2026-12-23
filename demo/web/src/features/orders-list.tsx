import { useInfiniteQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { Order } from '../api/client';
import { queries } from '../api/queries';
import { ErrorAlert } from '../components/error-alert';
import { OrdersTable } from '../components/orders-table';
import { Button } from '../components/ui/button';
import { STATUS_LABEL, STATUSES } from '../lib/status';

/** The Orders the user may see: filtered by status, loaded page by page. */
export function OrdersList({
  actions,
}: {
  actions: (order: Order) => ReactNode;
}) {
  const [status, setStatus] = useState<Order['status'] | null>(null);
  const orders = useInfiniteQuery(queries.orders(status));

  return (
    <>
      <div role="group" aria-label="Статус" className="flex flex-wrap gap-2">
        {[null, ...STATUSES].map((option) => (
          <Button
            key={option ?? 'all'}
            variant={option === status ? 'default' : 'outline'}
            size="sm"
            aria-pressed={option === status}
            onClick={() => setStatus(option)}
          >
            {option === null ? 'Усі' : STATUS_LABEL[option]}
          </Button>
        ))}
      </div>
      <ErrorAlert error={orders.error} />
      {orders.data && <OrdersTable orders={orders.data} actions={actions} />}
      {orders.hasNextPage && (
        <Button
          variant="outline"
          className="self-center"
          disabled={orders.isFetchingNextPage}
          onClick={() => void orders.fetchNextPage()}
        >
          Показати ще
        </Button>
      )}
    </>
  );
}
