# Order status transitions as a conditional UPDATE (compare-and-set)

An **Order** changes status with a single statement, `UPDATE orders SET status = $to, <to>_at = now() WHERE id = $id AND status = $expected RETURNING *`. There is no explicit transaction, no `SELECT … FOR UPDATE` and no `version` column. This is safe in production. Under Postgres' default `READ COMMITTED` isolation, a second concurrent `UPDATE` on the same row waits for the first to commit, then re-evaluates its `WHERE` against the new row version. So the loser matches zero rows, and no transition silently overwrites another. The status itself acts as the version. Because it is one statement, nothing is held while application code runs, and it works unchanged behind PgBouncer in transaction pooling mode.

The service checks in this order:

1. Load the Order. If it is missing, or it belongs to another Customer and the caller is that Customer, return `404`.
2. Check the transition table against the current status and the caller's role. If the transition does not exist, return `409`. If the role is wrong, return `403`.
3. Run the conditional `UPDATE` with the status read in step 1. Zero rows means someone changed the status in between, so return `409`.

## Considered Options

- **`version` column (optimistic locking)**: catches concurrent changes to any field and can back `ETag`/`If-Match`. Unneeded while Order Items are immutable and only the status changes. It is a candidate for _Decide on scope extensions_.
- **`SELECT … FOR UPDATE` in a transaction**: holds a row lock and a pooled connection while code decides, and scales worse under load.
- **`SERIALIZABLE` isolation with retries**: the strongest guarantee, but it needs retry logic and goes far beyond the problem.

## Consequences

When to move off this pattern:

- If a transition must also write another row atomically (a status-change journal, an outbox event), wrap the same conditional `UPDATE` plus the `INSERT` in one transaction. The pattern does not change.
- If a transition depends on other rows (for example, stock), lock those rows (`FOR UPDATE`) or update them conditionally (`… WHERE qty >= $n`).
- If clients start editing several fields based on a copy they read earlier, add a `version` column with `If-Match`.
