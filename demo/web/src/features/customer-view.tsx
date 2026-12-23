import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, unwrap } from '../api/client';
import { queries } from '../api/queries';
import { ErrorAlert } from '../components/error-alert';
import { Button } from '../components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../components/ui/card';
import { formatMoney } from '../lib/money';
import { OrdersList } from './orders-list';
import { useChangeOrder } from './use-change-order';

export function CustomerView() {
  const change = useChangeOrder();

  return (
    <>
      <PlaceOrder />
      <Card>
        <CardHeader>
          <CardTitle>Мої замовлення</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ErrorAlert error={change.error} />
          <OrdersList
            actions={(order) =>
              order.status === 'pending' && (
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={change.isPending}
                  onClick={() =>
                    change.mutate({ id: order.id, action: 'cancel' })
                  }
                >
                  Скасувати
                </Button>
              )
            }
          />
        </CardContent>
      </Card>
    </>
  );
}

function PlaceOrder() {
  const queryClient = useQueryClient();
  const products = useQuery(queries.products());
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const items = Object.entries(quantities)
    .filter(([, quantity]) => quantity > 0)
    .map(([productId, quantity]) => ({ productId, quantity }));

  const place = useMutation({
    // No prices: the service takes them from its Catalog.
    mutationFn: async () =>
      unwrap(await api.POST('/api/v1/orders', { body: { items } })),
    onSuccess: async () => {
      setQuantities({});
      await queryClient.invalidateQueries({
        queryKey: queries.allOrders(),
      });
    },
  });

  function add(productId: string, step: number) {
    setQuantities((current) => ({
      ...current,
      [productId]: Math.max(0, (current[productId] ?? 0) + step),
    }));
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Нове замовлення</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ErrorAlert error={products.error ?? place.error} />
        <ul className="flex flex-col gap-2">
          {products.data?.map((product) => (
            <li key={product.id} className="flex items-center gap-3">
              <span className="flex-1">{product.name}</span>
              <span className="text-muted-foreground">
                {formatMoney(product.price)}
              </span>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={`Менше: ${product.name}`}
                onClick={() => add(product.id, -1)}
              >
                −
              </Button>
              <span className="w-6 text-center tabular-nums">
                {quantities[product.id] ?? 0}
              </span>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={`Більше: ${product.name}`}
                onClick={() => add(product.id, 1)}
              >
                +
              </Button>
            </li>
          ))}
        </ul>
        <Button
          className="self-start"
          disabled={items.length === 0 || place.isPending}
          onClick={() => place.mutate()}
        >
          Замовити
        </Button>
      </CardContent>
    </Card>
  );
}
