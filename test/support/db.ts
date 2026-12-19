import type { Client } from 'pg';

/**
 * Waits until `count` other sessions are blocked on a lock, such as the
 * row lock `client` holds. Fails after 5 s.
 */
export async function waitForLockWaiters(client: Client, count: number) {
  const deadline = Date.now() + 5000;
  for (;;) {
    // Inside a transaction, statistics views keep their first snapshot.
    await client.query('SELECT pg_stat_clear_snapshot()');
    const { rows } = await client.query<{ waiting: number }>(
      `SELECT count(*)::int AS waiting FROM pg_stat_activity
       WHERE datname = current_database()
         AND wait_event_type = 'Lock'
         AND pid <> pg_backend_pid()`,
    );
    if ((rows[0]?.waiting ?? 0) >= count) {
      return;
    }
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${String(count)} lock waiters`);
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
