import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  changeOrder,
  type Order,
  type OrderAction,
} from '../api/client';
import { queries } from '../api/queries';
import { ErrorAlert } from '../components/error-alert';
import { Alert, AlertDescription, AlertTitle } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '../components/ui/card';
import { OrdersList } from './orders-list';
import { useChangeOrder } from './use-change-order';

/** What Staff can do next from each status. */
const NEXT_ACTIONS: Record<Order['status'], OrderAction[]> = {
  pending: ['pay', 'cancel'],
  paid: ['ship', 'cancel'],
  shipped: ['deliver'],
  delivered: [],
  cancelled: [],
};

const ACTION_LABEL: Record<OrderAction, string> = {
  pay: 'Pay',
  ship: 'Ship',
  deliver: 'Deliver',
  cancel: 'Cancel',
};

export function StaffView() {
  const change = useChangeOrder();
  const race = useShipRace();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Усі замовлення</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ErrorAlert error={change.error ?? race.error} />
        {race.data && (
          <Alert>
            <AlertTitle>Два паралельні ship</AlertTitle>
            <AlertDescription>
              <ol>
                {race.data.map((outcome, index) => (
                  <li key={index}>
                    Запит {index + 1}: {outcome}
                  </li>
                ))}
              </ol>
            </AlertDescription>
          </Alert>
        )}
        <OrdersList
          actions={(order) => (
            <>
              {order.status === 'paid' && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={race.isPending}
                  onClick={() => race.mutate(order.id)}
                >
                  Ship × 2
                </Button>
              )}
              {NEXT_ACTIONS[order.status].map((action) => (
                <Button
                  key={action}
                  variant={action === 'cancel' ? 'destructive' : 'default'}
                  size="sm"
                  disabled={change.isPending || race.isPending}
                  onClick={() => change.mutate({ id: order.id, action })}
                >
                  {ACTION_LABEL[action]}
                </Button>
              ))}
            </>
          )}
        />
      </CardContent>
    </Card>
  );
}

/**
 * Two Staff members shipping one Order at the same moment. Exactly one
 * request succeeds; the other gets a `409` (ADR 0004).
 */
function useShipRace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      Promise.all([
        describe(changeOrder(id, 'ship')),
        describe(changeOrder(id, 'ship')),
      ]),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: queries.allOrders() }),
  });
}

/** The outcome of a request as text. Anything but an HTTP answer throws. */
async function describe(request: Promise<Order>): Promise<string> {
  try {
    const order = await request;
    return `200, Order тепер ${order.status}`;
  } catch (error) {
    if (error instanceof ApiError) {
      return `${String(error.status)}, ${error.message}`;
    }
    throw error;
  }
}
