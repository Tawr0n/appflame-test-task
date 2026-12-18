# Order status transitions as action endpoints

An **Order** changes status through one `POST` endpoint per transition: `POST /api/v1/orders/{id}/pay`, `/ship`, `/deliver` and `/cancel`. Each takes no body and returns `200` with the updated Order. We do not use `PATCH /orders/{id}` with `{ "status": … }`. A status change is not a field edit. It is a command, and the role and the current status gate it (see the transition table and ADR 0004). With one endpoint per transition, the OpenAPI spec shows each command with its own allowed roles and its own `403`/`409` responses. Each handler maps to exactly one row of the transition table. `cancel` is the one shared action, and the server sets `cancelledBy` from the caller's role.

## Considered Options

- **`PATCH /orders/{id}` with `{ "status": "paid" }`**: one endpoint that looks like plain REST. But `PATCH` promises a partial update of a representation, and here the client could not set any other field. The whole transition table ends up in one handler. The spec cannot say which target status each role may request.
- **`POST /orders/{id}/transitions` with `{ "to": "paid" }`**: models the command explicitly, but keeps both drawbacks of `PATCH`: one handler, and transitions that are not visible in the spec.

## Consequences

Adding a lifecycle state means adding an endpoint, not only a new enum value. This is a public contract change that the generated React client picks up.
