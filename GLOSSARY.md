# Ordering

A service where **Customers** place and track their own **Orders**, and **Staff** move them through their lifecycle. Users themselves live in the PHP monolith; this context only refers to them.

## Language

**Order**:
A request by a single **Customer** to buy one or more things, moving through a fixed lifecycle.
_Avoid_: Purchase, transaction, cart

**Order Item**:
One line of an **Order**: a **Product**, a quantity, and the **Product**'s price as it was when the **Order** was placed.
_Avoid_: Line, position, entry

**Product**:
Something the shop sells, at a price set by the shop.
_Avoid_: Item, good, SKU, article

**Catalog**:
The set of **Products** a **Customer** can order from.
_Avoid_: Menu, inventory, price list

**Customer**:
The monolith user who placed an **Order**, known here only by their monolith user id. A Customer sees only their own **Orders**.
_Avoid_: Owner, user, buyer, client

**Staff**:
A monolith user acting on behalf of the shop, who advances **Orders** placed by any **Customer**.
_Avoid_: Admin, operator, manager

## Order lifecycle

**Pending**:
An **Order** that has been placed but not yet paid. Every **Order** starts here, and only here can its **Customer** cancel it.

**Paid**:
An **Order** whose payment **Staff** has confirmed.

**Shipped**:
A **Paid** **Order** that has left the shop.

**Delivered**:
A **Shipped** **Order** that has reached its **Customer**. Final.

**Cancelled**:
An **Order** that will not be fulfilled, cancelled before it was **Shipped**. Final.
_Avoid_: Deleted, rejected, voided
