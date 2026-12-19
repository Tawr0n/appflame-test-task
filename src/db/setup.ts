import { parseDatabaseEnv } from '../config/env.js';
import { runMigrations } from './migrate.js';
import { runSeed } from './seed.js';

// `pnpm db:setup` (and compose's `migrate` service) runs this file: the
// schema first, then the demo Catalog.
const { DATABASE_URL } = parseDatabaseEnv(process.env);
await runMigrations(DATABASE_URL);
await runSeed(DATABASE_URL);
