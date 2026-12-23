import type { ReactNode } from 'react';
import type { Order } from '../api/client';
import { formatMoney } from '../lib/money';
import { STATUS_LABEL } from '../lib/status';
import { Badge } from './ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table';

export function OrdersTable({
  orders,
  actions,
}: {
  orders: Order[];
  /** The buttons in the last cell of an Order's row. */
  actions: (order: Order) => ReactNode;
}) {
  if (orders.length === 0) {
    return <p className="text-sm text-muted-foreground">Замовлень немає.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Order</TableHead>
          <TableHead>Customer</TableHead>
          <TableHead>Товари</TableHead>
          <TableHead>Сума</TableHead>
          <TableHead>Статус</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {orders.map((order) => (
          <TableRow key={order.id}>
            {/* The end of a UUIDv7 is random; its start is the time. */}
            <TableCell className="font-mono" title={order.id}>
              …{order.id.slice(-6)}
            </TableCell>
            <TableCell>{order.customerId}</TableCell>
            <TableCell className="whitespace-normal">
              {order.items
                .map((item) => `${item.productName} × ${String(item.quantity)}`)
                .join(', ')}
            </TableCell>
            <TableCell>{formatMoney(order.total)}</TableCell>
            <TableCell>
              <Badge
                variant={order.status === 'cancelled' ? 'outline' : 'secondary'}
              >
                {STATUS_LABEL[order.status]}
              </Badge>
              <StatusHistory order={order} />
            </TableCell>
            <TableCell>
              <div className="flex justify-end gap-2">{actions(order)}</div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

const formatTime = new Intl.DateTimeFormat('uk-UA', {
  dateStyle: 'short',
  timeStyle: 'medium',
});

/** When the Order entered each status, oldest first. */
function StatusHistory({ order }: { order: Order }) {
  const steps = [
    { label: STATUS_LABEL.pending, at: order.createdAt },
    { label: STATUS_LABEL.paid, at: order.paidAt },
    { label: STATUS_LABEL.shipped, at: order.shippedAt },
    { label: STATUS_LABEL.delivered, at: order.deliveredAt },
    {
      label: `${STATUS_LABEL.cancelled} (${order.cancelledBy ?? ''})`,
      at: order.cancelledAt,
    },
  ];
  return (
    <ul className="mt-1 text-xs text-muted-foreground">
      {steps.map(
        ({ label, at }) =>
          at !== null && (
            <li key={label}>
              {label}: {formatTime.format(new Date(at))}
            </li>
          ),
      )}
    </ul>
  );
}
