import {
  Global,
  Inject,
  Logger,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { ENV, type Env } from '../config/env.js';
import * as schema from './schema.js';

export type Database = NodePgDatabase<typeof schema>;

/** DI token for the Drizzle client. */
export const DB = Symbol('DB');
const PG_POOL = Symbol('PG_POOL');
const logger = new Logger('Database');
// Without these, `pg` waits forever for a connection or a reply, so a stalled
// database ties up every pool slot. A query that times out releases its
// client with an error, and the pool replaces it.
const CONNECT_TIMEOUT_MS = 5000;
const QUERY_TIMEOUT_MS = 5000;

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      inject: [ENV],
      useFactory: (env: Env): Pool => {
        const pool = new Pool({
          connectionString: env.DATABASE_URL,
          max: env.DB_POOL_MAX,
          connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
          query_timeout: QUERY_TIMEOUT_MS,
        });
        // An idle connection the server drops (restart, failover) emits
        // 'error' on the pool; without a listener Node kills the process.
        // The pool discards that connection and opens a new one on demand.
        pool.on('error', (error) => {
          logger.warn(`Idle database connection lost: ${error.message}`);
        });
        return pool;
      },
    },
    {
      provide: DB,
      inject: [PG_POOL],
      useFactory: (pool: Pool): Database =>
        drizzle({ client: pool, schema, casing: 'snake_case' }),
    },
  ],
  exports: [DB],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  /** Runs after the HTTP server has drained, so no query loses its pool. */
  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
