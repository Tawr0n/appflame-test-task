/** The role an identity token carries. One token, one role. */
export const Role = {
  Customer: 'customer',
  Staff: 'staff',
} as const;
export type Role = (typeof Role)[keyof typeof Role];
