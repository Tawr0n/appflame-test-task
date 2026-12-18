# Tests go through HTTP against a real PostgreSQL in Testcontainers

Most tests are HTTP-level integration tests. Each boots the Nest app in-process, sends requests with Fastify's `app.inject()`, and hits a real `postgres:18` started by Testcontainers. Unit tests cover only pure domain logic: the status transition table and Order totals. We chose this because the service's real risks live in SQL and the HTTP layer: the conditional status `UPDATE` (ADR 0004), `CHECK` constraints, validation, and the `400/403/404/409` contract. A mocked repository would only test the mocks.

One container serves the whole run. A Vitest `globalSetup` applies migrations with the same runner as `db:migrate` and loads the Catalog with the same `db:seed`, so both scripts are exercised. Each test starts from `TRUNCATE orders, order_items`, and test files run sequentially (`fileParallelism: false`). A single test fires two concurrent transitions at one Pending Order. It asserts exactly one `200` and one `409`, and that the final status matches the winner.

## Considered Options

- **Unit tests with a mocked repository**: fastest, but they never run the conditional `UPDATE` or the database constraints.
- **PGlite (Postgres in WASM)**: no Docker needed, but it has a single connection and a different driver than `pg`, so it cannot honestly test concurrent transitions.
- **`pg-mem`**: an incomplete emulation; `uuidv7()`, `RETURNING` and `CHECK` may behave differently.
- **A test database in `docker compose`**: needs a manual `up` before tests, makes it easy to run tests against the dev database, and its fixed port clashes across parallel git worktrees.
- **A database per Vitest worker, or a rollback transaction per test**: faster, but the first needs template-database plumbing, and the second requires swapping the app's pooled connection and rules out the concurrency test.

## Consequences

- Running tests needs Docker, locally and in CI. GitHub's `ubuntu-latest` runners have it.
- Vitest needs `unplugin-swc`, because esbuild does not emit the decorator metadata Nest's DI depends on. Neither SWC nor esbuild type-checks, so CI runs `tsc --noEmit` as a separate step.
