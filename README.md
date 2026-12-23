# appflame-test-task

An orders service: a small REST API on NestJS and PostgreSQL where Customers
place Orders from a Catalog and Staff move them through their lifecycle. This
README covers running, testing and using it; the reasoning lives in the
architecture note ([Українська](ARCHITECTURE.md),
[English](ARCHITECTURE.en.md), [Español](ARCHITECTURE.es.md)) and in the
ADRs under [`docs/adr/`](docs/adr/). The domain terms are in
[`GLOSSARY.md`](GLOSSARY.md).

## Requirements

- **Docker** with Compose: enough to run the service, and needed by the tests.
- **Node 26 and pnpm** (the version in `packageManager`): only for the host
  dev loop, tests and checks. Node no longer ships corepack since Node 25, so
  install it first: `npm install --global corepack@latest`, then
  `corepack enable`.
- **curl** and **jq**: only for the API examples below.

TypeScript is pinned to `~6.0.3` because typescript-eslint, which runs the
type-aware lint rules, supports only TypeScript below 6.1.0.

## Run with Compose

```bash
docker compose up
```

This builds the image, starts Postgres, writes a `dev-` key pair, applies the
migrations, seeds the Catalog and starts the app:

- API base path: `http://127.0.0.1:3000/api/v1`
- Swagger UI: <http://127.0.0.1:3000/api/docs>
- Health: <http://127.0.0.1:3000/health/ready>
- Postgres: `127.0.0.1:5432` (user, password and database `orders`)

Both ports are bound to `127.0.0.1` only. To pick other ports, for example
to run several git worktrees side by side, copy `.env.example` to `.env` and
change `APP_PORT` and `DB_PORT`. Compose reads them from there. The URLs in
this README use the default port 3000; replace it with your `APP_PORT`.

To see the service behind nginx with a React SPA and a PHP stand-in for the
monolith, run the [demo](demo/README.md) (in Ukrainian).

## Host dev loop

Run the app on the host with watch mode, against Postgres in Docker:

```bash
cp .env.example .env
pnpm install
docker compose up -d --wait postgres
pnpm build
pnpm db:setup
pnpm keys:dev
pnpm start:dev
```

`pnpm build` comes first because `db:setup` runs the compiled script from
`dist/`. `--wait` returns only once Postgres is healthy, so `db:setup` does
not race its first start. `pnpm keys:dev` writes a `dev-` key pair into
`keys/` for `pnpm token:dev`. If you changed `DB_PORT`, change the port in
`DATABASE_URL` too.

## Getting a token

Every `/api/v1` route needs a bearer token. In production the monolith's
edge issues it; locally, mint one for the key Compose wrote. Run these from
the repository in a second terminal, since `docker compose up` holds the
first one (or start it with `docker compose up -d`):

```bash
docker compose run --rm keys token --role customer --sub c-1
docker compose run --rm keys token --role staff --sub s-1
```

`--role` is `customer` or `staff`; `--sub` is the monolith user id the token
speaks for. Tokens live 1 hour. In the host dev loop, use
`pnpm token:dev --role customer --sub c-1` instead.

These keys and tokens are accepted only because `AUTH_DEV_KEYS=true`: it lets
the service trust keys whose id starts with `dev-` and tokens that live up to
1 hour. Never set it outside development. See
[ADR 0008](docs/adr/0008-service-verifies-asymmetric-jwt-from-the-edge.md).

## Using the API

```bash
CUSTOMER=$(docker compose run --rm keys token --role customer --sub c-1)
STAFF=$(docker compose run --rm keys token --role staff --sub s-1)
```

List the Catalog:

```bash
curl -s http://127.0.0.1:3000/api/v1/products \
  -H "Authorization: Bearer $CUSTOMER"
```

Place an Order as the Customer; prices come from the Catalog:

```bash
ORDER_ID=$(curl -s http://127.0.0.1:3000/api/v1/orders \
  -H "Authorization: Bearer $CUSTOMER" \
  -H 'Content-Type: application/json' \
  -d '{"items":[{"productId":"p-espresso","quantity":2}]}' | jq -r .id)
```

Pay it as Staff, moving it from `pending` to `paid`:

```bash
curl -s -X POST "http://127.0.0.1:3000/api/v1/orders/$ORDER_ID/pay" \
  -H "Authorization: Bearer $STAFF"
```

`ship`, `deliver` and `cancel` work the same way, and
`GET /api/v1/orders` lists Orders with a cursor, filters and sorting. Errors
are RFC 9457 problem details. The full contract is in Swagger UI at
<http://127.0.0.1:3000/api/docs> and in the committed
[`openapi.json`](openapi.json).

The seeded Catalog holds `p-espresso`, `p-cappuccino`, `p-croissant` and
`p-beans-1kg`; any other `productId` is `422` with `unknownProductIds`.

## Trying it in Swagger UI

1. Open <http://127.0.0.1:3000/api/docs> and mint a Customer token as in
   [Getting a token](#getting-a-token).
2. Click **Authorize**, paste the token **without** `Bearer ` (Swagger UI
   adds it), then **Authorize** and **Close**.
3. On `POST /api/v1/orders`, click **Try it out**, set the body to
   `{"items":[{"productId":"p-espresso","quantity":2}]}` and click
   **Execute**: `201` with the new Order and its `location` header.
4. To act as Staff, click **Authorize**, then **Logout**, and paste a Staff
   token. Call `POST /api/v1/orders/{id}/pay` with the `id` from step 3:
   `200`, the Order is `paid`.

## Who may do what

An Order moves `pending` → `paid` → `shipped` → `delivered`, and can be
`cancelled` before it ships. `delivered` and `cancelled` are final.

| Action         | Customer                       | Staff                    |
| -------------- | ------------------------------ | ------------------------ |
| Place an Order | yes                            | no (`403`)               |
| List and read  | own Orders only                | every Order              |
| `pay`          | no (`403` on a Pending Order)  | from `pending`           |
| `ship`         | no (`403` on a Paid Order)     | from `paid`              |
| `deliver`      | no (`403` on a Shipped Order)  | from `shipped`           |
| `cancel`       | own Order, from `pending` only | from `pending` or `paid` |

The other answers you will see:

- `409`: the action is not allowed from the Order's current status, for
  either role, such as paying a Paid Order or cancelling a Delivered one.
- `404`: a Customer asked for another Customer's Order. The service does not
  say whether it exists.
- `403`: a Customer filtered `GET /api/v1/orders` by another `customerId`.

## Tests and checks

```bash
pnpm test
```

Runs the unit and integration tests with coverage. The integration tests
start their own Postgres with Testcontainers, so Docker must be running; no
`.env` is needed.

```bash
pnpm lint
pnpm format:check
pnpm openapi:check
```

CI runs all of these, plus `pnpm exec tsc --noEmit` and `pnpm build`. `openapi:check` fails when
the committed `openapi.json` no longer matches the code; `pnpm openapi:export`
rewrites it.

## Scripts

| Script                | What it does                                                |
| --------------------- | ----------------------------------------------------------- |
| `pnpm build`          | Compiles `src/` to `dist/`.                                 |
| `pnpm start:dev`      | Runs the app in watch mode with `.env`.                     |
| `pnpm db:migrate`     | Applies the SQL migrations in `drizzle/`.                   |
| `pnpm db:seed`        | Seeds the Catalog; safe to run again.                       |
| `pnpm db:setup`       | `db:migrate`, then `db:seed`.                               |
| `pnpm keys:dev`       | Writes a `dev-` key pair into `keys/`, unless one is there. |
| `pnpm token:dev`      | Prints a 1 h token: `--role <customer\|staff> --sub <id>`.  |
| `pnpm test`           | Unit and integration tests with coverage (needs Docker).    |
| `pnpm lint`           | ESLint with type-aware rules, no warnings allowed.          |
| `pnpm format:check`   | Checks formatting with Prettier; `pnpm format` fixes it.    |
| `pnpm openapi:export` | Builds and rewrites `openapi.json`.                         |
| `pnpm openapi:check`  | Fails when `openapi.json` is out of date.                   |
