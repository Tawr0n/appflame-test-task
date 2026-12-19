import { z } from 'zod';

const LogLevel = {
  Fatal: 'fatal',
  Error: 'error',
  Warn: 'warn',
  Info: 'info',
  Debug: 'debug',
  Trace: 'trace',
  Silent: 'silent',
} as const;
type LogLevel = (typeof LogLevel)[keyof typeof LogLevel];

/**
 * An empty value such as `PORT=` means "not set", so the default applies.
 * Without this, `z.coerce.number()` turns `''` into `0`.
 */
function emptyAsUnset<T extends z.ZodType>(schema: T) {
  return z.preprocess((value) => (value === '' ? undefined : value), schema);
}

const databaseUrlSchema = z.url({ protocol: /^postgres(ql)?$/ });

/** What the database scripts (`db:migrate`, `db:seed`, `db:setup`) need. */
const databaseEnvSchema = z.object({ DATABASE_URL: databaseUrlSchema });

export const envSchema = z
  .object({
    DATABASE_URL: databaseUrlSchema,
    HOST: z.string().min(1).default('127.0.0.1'),
    PORT: emptyAsUnset(
      z.coerce.number().int().min(0).max(65_535).default(3000),
    ),
    LOG_LEVEL: z.enum(LogLevel).default(LogLevel.Info),
    DB_POOL_MAX: emptyAsUnset(z.coerce.number().int().min(1).default(10)),
    SHUTDOWN_TIMEOUT_MS: emptyAsUnset(
      z.coerce.number().int().min(1).default(10_000),
    ),
    // How long readiness reports `503` before the HTTP server closes, so
    // load balancers stop routing here first.
    SHUTDOWN_DRAIN_DELAY_MS: emptyAsUnset(
      z.coerce.number().int().min(0).default(5000),
    ),
    // The public keys that verify identity tokens, as a JWKS file.
    AUTH_JWKS_FILE: z.string().min(1),
    // The `iss` and `aud` every identity token must carry.
    AUTH_ISSUER: z.string().min(1),
    AUTH_AUDIENCE: z.string().min(1),
    // Allows `dev-` keys and token lifetimes up to 1 h. Only the exact
    // strings count, so a typo stops the app instead of flipping the mode.
    AUTH_DEV_KEYS: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    // Serves Swagger UI at `/api/docs` and the spec at `/api/openapi.json`,
    // both without a token. Off unless set, so production does not list its
    // routes to anyone who asks; the committed `openapi.json` is the contract.
    OPENAPI_DOCS: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
  })
  .refine((env) => env.SHUTDOWN_DRAIN_DELAY_MS < env.SHUTDOWN_TIMEOUT_MS, {
    path: ['SHUTDOWN_DRAIN_DELAY_MS'],
    error: 'Must be less than SHUTDOWN_TIMEOUT_MS',
  });

export type Env = z.infer<typeof envSchema>;

/** DI token for the parsed, typed environment. */
export const ENV = Symbol('ENV');

/**
 * Parses the environment once at boot. Throws on an invalid value, so the
 * app never starts with a broken configuration.
 */
export function parseEnv(source: Record<string, string | undefined>): Env {
  return parseWith(envSchema, source);
}

/**
 * Parses only what the database scripts need, so a migration job does not
 * have to carry the app's auth configuration.
 */
export function parseDatabaseEnv(
  source: Record<string, string | undefined>,
): z.infer<typeof databaseEnvSchema> {
  return parseWith(databaseEnvSchema, source);
}

function parseWith<T extends z.ZodType>(
  schema: T,
  source: Record<string, string | undefined>,
): z.infer<T> {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
