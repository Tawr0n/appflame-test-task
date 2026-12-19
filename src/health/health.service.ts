import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { setTimeout } from 'node:timers/promises';
import { ENV, type Env } from '../config/env.js';
import { type Database, DB } from '../db/db.module.js';

const DATABASE_PING_TIMEOUT_MS = 1000;

@Injectable()
export class HealthService implements BeforeApplicationShutdown {
  private readonly logger = new Logger(HealthService.name);
  private shuttingDown = false;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /**
   * Nest calls this on a shutdown signal, before the HTTP server closes.
   * Readiness turns `503` and the server keeps serving for
   * SHUTDOWN_DRAIN_DELAY_MS, so load balancers see it and stop routing here
   * before new connections are refused.
   */
  async beforeApplicationShutdown(): Promise<void> {
    this.shuttingDown = true;
    await setTimeout(this.env.SHUTDOWN_DRAIN_DELAY_MS);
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
