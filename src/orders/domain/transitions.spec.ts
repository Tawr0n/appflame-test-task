import { describe, expect, it } from 'vitest';
import { Role } from '../../auth/role.js';
import { OrderStatus } from './order-status.js';
import {
  decideTransition,
  OrderAction,
  type TargetStatus,
  type TransitionDecision,
} from './transitions.js';

const notAllowed: TransitionDecision = { outcome: 'not-allowed' };
const forbidden: TransitionDecision = { outcome: 'forbidden' };
const allowedTo = (to: TargetStatus): TransitionDecision => ({
  outcome: 'allowed',
  to,
});

// Every cell of status × action × role, written out from the spec's
// transition table (§3), not derived from the code under test.
const cells: [OrderStatus, OrderAction, Role, TransitionDecision][] = [
  // Pending
  ['pending', 'pay', 'staff', allowedTo('paid')],
  ['pending', 'pay', 'customer', forbidden],
  ['pending', 'ship', 'staff', notAllowed],
  ['pending', 'ship', 'customer', notAllowed],
  ['pending', 'deliver', 'staff', notAllowed],
  ['pending', 'deliver', 'customer', notAllowed],
  ['pending', 'cancel', 'staff', allowedTo('cancelled')],
  ['pending', 'cancel', 'customer', allowedTo('cancelled')],
  // Paid
  ['paid', 'pay', 'staff', notAllowed],
  ['paid', 'pay', 'customer', notAllowed],
  ['paid', 'ship', 'staff', allowedTo('shipped')],
  ['paid', 'ship', 'customer', forbidden],
  ['paid', 'deliver', 'staff', notAllowed],
  ['paid', 'deliver', 'customer', notAllowed],
  ['paid', 'cancel', 'staff', allowedTo('cancelled')],
  ['paid', 'cancel', 'customer', forbidden],
  // Shipped
  ['shipped', 'pay', 'staff', notAllowed],
  ['shipped', 'pay', 'customer', notAllowed],
  ['shipped', 'ship', 'staff', notAllowed],
  ['shipped', 'ship', 'customer', notAllowed],
  ['shipped', 'deliver', 'staff', allowedTo('delivered')],
  ['shipped', 'deliver', 'customer', forbidden],
  ['shipped', 'cancel', 'staff', notAllowed],
  ['shipped', 'cancel', 'customer', notAllowed],
  // Delivered: final
  ['delivered', 'pay', 'staff', notAllowed],
  ['delivered', 'pay', 'customer', notAllowed],
  ['delivered', 'ship', 'staff', notAllowed],
  ['delivered', 'ship', 'customer', notAllowed],
  ['delivered', 'deliver', 'staff', notAllowed],
  ['delivered', 'deliver', 'customer', notAllowed],
  ['delivered', 'cancel', 'staff', notAllowed],
  ['delivered', 'cancel', 'customer', notAllowed],
  // Cancelled: final
  ['cancelled', 'pay', 'staff', notAllowed],
  ['cancelled', 'pay', 'customer', notAllowed],
  ['cancelled', 'ship', 'staff', notAllowed],
  ['cancelled', 'ship', 'customer', notAllowed],
  ['cancelled', 'deliver', 'staff', notAllowed],
  ['cancelled', 'deliver', 'customer', notAllowed],
  ['cancelled', 'cancel', 'staff', notAllowed],
  ['cancelled', 'cancel', 'customer', notAllowed],
];

describe('decideTransition', () => {
  it('covers every status × action × role', () => {
    const statuses = Object.values(OrderStatus);
    const actions = Object.values(OrderAction);
    const roles = Object.values(Role);
    expect(cells).toHaveLength(statuses.length * actions.length * roles.length);
  });

  it.each(cells)(
    'a %s Order, action %s, by %s → %o',
    (from, action, role, expected) => {
      expect(decideTransition(from, action, role)).toEqual(expected);
    },
  );
});
