import { describe, expect, inject, it } from 'vitest';
import { createApp } from '../src/create-app.js';
import { createTestApp } from './support/app.js';
import { testJwks } from './support/tokens.js';

/** The run's key set, renamed to look like a compose dev key. */
function devJwks() {
  const [key] = testJwks().keys;
  return { keys: [{ ...key, kid: 'dev-2026-12-19' }] };
}

describe('app start', () => {
  it('fails on an invalid environment and names the variable', async () => {
    await expect(createTestApp({ DB_POOL_MAX: 'many' })).rejects.toThrow(
      /DB_POOL_MAX/,
    );
  });

  it('refuses a development key unless AUTH_DEV_KEYS is true', async () => {
    await expect(createTestApp({}, { jwks: devJwks() })).rejects.toThrow(
      /dev-2026-12-19.*AUTH_DEV_KEYS/,
    );
  });

  it('starts with a development key when AUTH_DEV_KEYS is true', async () => {
    const app = await createTestApp(
      { AUTH_DEV_KEYS: 'true' },
      { jwks: devJwks() },
    );
    await app.close();
  });

  it('refuses an AUTH_DEV_KEYS value other than true or false', async () => {
    await expect(createTestApp({ AUTH_DEV_KEYS: 'yes' })).rejects.toThrow(
      /AUTH_DEV_KEYS/,
    );
  });

  it('fails when AUTH_JWKS_FILE cannot be read and names the variable', async () => {
    // No `jwks` option, so the app reads the file as in production.
    await expect(
      createApp({
        DATABASE_URL: inject('databaseUrl'),
        LOG_LEVEL: 'silent',
        AUTH_JWKS_FILE: '/no/such/jwks.json',
        AUTH_ISSUER: 'https://monolith.test',
        AUTH_AUDIENCE: 'orders',
      }),
    ).rejects.toThrow(/AUTH_JWKS_FILE \/no\/such\/jwks\.json/);
  });
});
