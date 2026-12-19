import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { exportJWK, generateKeyPair, type JWK } from 'jose';
import type { TestProject } from 'vitest/node';
import { runMigrations } from '../../src/db/migrate.js';
import { runSeed } from '../../src/db/seed.js';
import { TEST_KID } from './tokens.js';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
    authKeys: { privateJwk: JWK; publicJwk: JWK };
  }
}

/**
 * One real Postgres per test run, migrated and seeded with the same code as
 * `db:setup`, and one in-memory ES256 key pair that signs the test tokens.
 */
export default async function setup(
  project: TestProject,
): Promise<() => Promise<void>> {
  const container = await new PostgreSqlContainer('postgres:18').start();
  const databaseUrl = container.getConnectionUri();

  await runMigrations(databaseUrl);
  await runSeed(databaseUrl);
  project.provide('databaseUrl', databaseUrl);

  const { privateKey, publicKey } = await generateKeyPair('ES256', {
    extractable: true,
  });
  const keyFields = { kid: TEST_KID, alg: 'ES256', use: 'sig' };
  project.provide('authKeys', {
    privateJwk: { ...(await exportJWK(privateKey)), ...keyFields },
    publicJwk: { ...(await exportJWK(publicKey)), ...keyFields },
  });

  return async () => {
    await container.stop();
  };
}
