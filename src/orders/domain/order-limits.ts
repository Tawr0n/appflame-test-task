/**
 * How many Order Items an Order holds and how many of one Product an Order
 * Item asks for. The request schema and the database `CHECK` share them.
 */
export const OrderLimits = {
  minItems: 1,
  maxItems: 50,
  minQuantity: 1,
  maxQuantity: 99,
} as const;
