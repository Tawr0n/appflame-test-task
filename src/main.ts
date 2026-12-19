import { ENV, type Env } from './config/env.js';
import { createApp } from './create-app.js';

const app = await createApp(process.env);
const env = app.get<symbol, Env>(ENV);

// Shutdown is readiness-first: Nest's shutdown hooks flip readiness to 503
// and wait SHUTDOWN_DRAIN_DELAY_MS, Fastify drains in-flight requests, then
// the pool closes. If draining outlasts SHUTDOWN_TIMEOUT_MS, exit anyway.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    setTimeout(() => {
      console.error(
        `Shutdown did not finish within ${String(env.SHUTDOWN_TIMEOUT_MS)} ms; exiting`,
      );
      process.exit(1);
    }, env.SHUTDOWN_TIMEOUT_MS).unref();
  });
}

await app.listen({ host: env.HOST, port: env.PORT });
