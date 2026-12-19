import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createApp } from '../create-app.js';
import { createOpenApiDocument } from './openapi.js';

// The same relative path from `src/openapi/` and from `dist/openapi/`.
const OUTPUT = fileURLToPath(new URL('../../openapi.json', import.meta.url));

/**
 * Writes the committed `openapi.json`. The app is built but never started,
 * so no database or key file is needed: the values below only satisfy the
 * environment schema, and the pool connects on its first query.
 */
async function exportOpenApi(): Promise<void> {
  const app = await createApp(
    {
      DATABASE_URL: 'postgres://openapi-export.invalid/orders',
      LOG_LEVEL: 'silent',
      AUTH_JWKS_FILE: '/dev/null',
      AUTH_ISSUER: 'openapi-export',
      AUTH_AUDIENCE: 'openapi-export',
    },
    { jwks: { keys: [] } },
  );
  try {
    const document = createOpenApiDocument(app);
    await writeFile(OUTPUT, `${JSON.stringify(document, null, 2)}\n`);
  } finally {
    await app.close();
  }
}

// `pnpm openapi:export` runs this file directly.
if (import.meta.main) {
  await exportOpenApi();
}
