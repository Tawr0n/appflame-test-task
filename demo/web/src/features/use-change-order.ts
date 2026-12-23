import { useMutation, useQueryClient } from '@tanstack/react-query';
import { changeOrder, type OrderAction } from '../api/client';
import { queries } from '../api/queries';

/** Moves an Order through its lifecycle, then reloads the list. */
export function useChangeOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: OrderAction }) =>
      changeOrder(id, action),
    // Also after a failure: a 409 means the list on screen is out of date.
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: queries.allOrders() }),
  });
}
