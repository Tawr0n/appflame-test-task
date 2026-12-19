import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { parseDatabaseEnv } from '../config/env.js';

// The same relative path from `src/db/` and from `dist/db/`.
const migrationsFolder = fileURLToPath(
  new URL('../../drizzle', import.meta.url),
);

/**
 * Applies the committed SQL migrations. `db:migrate` and the test
 * `globalSetup` both call this, so tests exercise the real runner.
 */
export async function runMigrations(databaseUrl: string): Promise<void> {
  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  try {
    await migrate(drizzle({ client: pool }), { migrationsFolder });
  } finally {
    await pool.end();
  }
}

// `pnpm db:migrate` runs this file directly.
if (import.meta.main) {
  await runMigrations(parseDatabaseEnv(process.env).DATABASE_URL);
}
