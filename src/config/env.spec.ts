import { describe, expect, it } from 'vitest';
import { parseEnv } from './env.js';

const DATABASE_URL = 'postgres://orders:orders@127.0.0.1:5432/orders';
const AUTH = {
  AUTH_JWKS_FILE: '/run/keys/jwks.json',
  AUTH_ISSUER: 'https://monolith.example',
  AUTH_AUDIENCE: 'orders',
};

describe('parseEnv', () => {
  it('treats an empty number as unset, so the default applies', () => {
    const env = parseEnv({
      DATABASE_URL,
      ...AUTH,
      PORT: '',
      DB_POOL_MAX: '',
      SHUTDOWN_TIMEOUT_MS: '',
      SHUTDOWN_DRAIN_DELAY_MS: '',
    });

    expect(env).toMatchObject({
      PORT: 3000,
      DB_POOL_MAX: 10,
      SHUTDOWN_TIMEOUT_MS: 10_000,
      SHUTDOWN_DRAIN_DELAY_MS: 5000,
    });
  });

  it('rejects a zero shutdown timeout', () => {
    expect(() =>
      parseEnv({
        DATABASE_URL,
        ...AUTH,
        ...AUTH,
        SHUTDOWN_TIMEOUT_MS: '0',
        SHUTDOWN_DRAIN_DELAY_MS: '0',
      }),
    ).toThrow(/SHUTDOWN_TIMEOUT_MS/);
  });

  it('rejects a drain delay that is not shorter than the shutdown timeout', () => {
    expect(() =>
      parseEnv({
        DATABASE_URL,
        ...AUTH,
        ...AUTH,
        SHUTDOWN_TIMEOUT_MS: '1000',
        SHUTDOWN_DRAIN_DELAY_MS: '1000',
      }),
    ).toThrow(/SHUTDOWN_DRAIN_DELAY_MS/);
  });
});
