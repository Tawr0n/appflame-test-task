import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { setTimeout } from 'node:timers/promises';
import { type Database, DB } from '../db/db.module.js';

const DATABASE_PING_TIMEOUT_MS = 1000;

@Injectable()
export class HealthService implements BeforeApplicationShutdown {
  private readonly logger = new Logger(HealthService.name);
  private shuttingDown = false;

  constructor(@Inject(DB) private readonly db: Database) {}

  /**
   * Nest calls this on a shutdown signal, before the HTTP server closes, so
   * load balancers see `503` and stop routing here while requests drain.
   */
  beforeApplicationShutdown(): void {
    this.shuttingDown = true;
  }

  async isReady(): Promise<boolean> {
    if (this.shuttingDown) {
      return false;
    }
    return this.pingDatabase();
  }

  private async pingDatabase(): Promise<boolean> {
    const timer = new AbortController();
    const timeout = setTimeout(DATABASE_PING_TIMEOUT_MS, undefined, {
      signal: timer.signal,
    }).then(() => {
      throw new Error(
        `Database ping timed out after ${String(DATABASE_PING_TIMEOUT_MS)} ms`,
      );
    });

    try {
      await Promise.race([this.db.execute(sql`SELECT 1`), timeout]);
      return true;
    } catch (error) {
      this.logger.warn(`Readiness check failed: ${String(error)}`);
      return false;
    } finally {
      timer.abort();
    }
  }
}
