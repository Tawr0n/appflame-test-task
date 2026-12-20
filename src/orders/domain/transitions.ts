import { Role } from '../../auth/role.js';
import { OrderStatus } from './order-status.js';

/** A command that moves an Order to another status. */
export const OrderAction = {
  Pay: 'pay',
  Ship: 'ship',
  Deliver: 'deliver',
  Cancel: 'cancel',
} as const;
export type OrderAction = (typeof OrderAction)[keyof typeof OrderAction];

/** A status an Order can move to: every status but the initial Pending. */
export type TargetStatus = Exclude<OrderStatus, typeof OrderStatus.Pending>;

/**
 * What the transition table says about an action:
 * - `allowed`: the Order moves to `to`;
 * - `not-allowed`: no such transition from this status (`409`);
 * - `forbidden`: the transition exists, but not for this role (`403`).
 */
export type TransitionDecision =
  | { outcome: 'allowed'; to: TargetStatus }
  | { outcome: 'not-allowed' }
  | { outcome: 'forbidden' };

interface Transition {
  from: OrderStatus;
  action: OrderAction;
  to: TargetStatus;
  roles: readonly Role[];
}

/**
 * The transition table. Anything not listed is not allowed, so Delivered
 * and Cancelled are final. A Customer acts only on their own Order; the
 * service checks ownership before it asks this table.
 */
const TRANSITIONS: readonly Transition[] = [
  {
    from: OrderStatus.Pending,
    action: OrderAction.Pay,
    to: OrderStatus.Paid,
    roles: [Role.Staff],
  },
  {
    from: OrderStatus.Pending,
    action: OrderAction.Cancel,
    to: OrderStatus.Cancelled,
    roles: [Role.Customer, Role.Staff],
  },
  {
    from: OrderStatus.Paid,
    action: OrderAction.Ship,
    to: OrderStatus.Shipped,
    roles: [Role.Staff],
  },
  {
    from: OrderStatus.Paid,
    action: OrderAction.Cancel,
    to: OrderStatus.Cancelled,
    roles: [Role.Staff],
  },
  {
    from: OrderStatus.Shipped,
    action: OrderAction.Deliver,
    to: OrderStatus.Delivered,
    roles: [Role.Staff],
  },
];

/** Looks up `action` on an Order in status `from`, by a caller in `role`. */
export function decideTransition(
  from: OrderStatus,
  action: OrderAction,
  role: Role,
): TransitionDecision {
  const transition = TRANSITIONS.find(
    (row) => row.from === from && row.action === action,
  );
  if (transition === undefined) {
    return { outcome: 'not-allowed' };
  }
  if (!transition.roles.includes(role)) {
    return { outcome: 'forbidden' };
  }
  return { outcome: 'allowed', to: transition.to };
}
