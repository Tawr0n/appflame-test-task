// @ts-check
// Local development keys and tokens (ADR 0008), for the host dev loop:
//   pnpm keys:dev                  writes a `dev-` ES256 key pair
//   pnpm token:dev <role> [sub]    prints a 1 h identity token
// The JWKS goes to AUTH_JWKS_FILE; the private key sits next to it. Both
// stay out of git (`keys/` is ignored) and only work with AUTH_DEV_KEYS=true.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { exportJWK, generateKeyPair, importJWK, SignJWT } from 'jose';
import { z } from 'zod';

const ROLES = ['customer', 'staff'];
const LIFETIME_SECONDS = 60 * 60;
const privateJwkSchema = z.looseObject({ kty: z.string(), kid: z.string() });

/** @param {string} name */
function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set; copy .env.example to .env first`);
  }
  return value;
}

const jwksFile = requireEnv('AUTH_JWKS_FILE');
const privateKeyFile = join(dirname(jwksFile), 'private.jwk.json');

async function writeKeys() {
  const { privateKey, publicKey } = await generateKeyPair('ES256', {
    extractable: true,
  });
  const keyFields = {
    kid: `dev-${new Date().toISOString().slice(0, 10)}`,
    alg: 'ES256',
    use: 'sig',
  };
  const publicJwk = { ...(await exportJWK(publicKey)), ...keyFields };
  const privateJwk = { ...(await exportJWK(privateKey)), ...keyFields };

  await mkdir(dirname(jwksFile), { recursive: true });
  await writeFile(jwksFile, JSON.stringify({ keys: [publicJwk] }, null, 2));
  await writeFile(privateKeyFile, JSON.stringify(privateJwk, null, 2), {
    mode: 0o600,
  });
  process.stdout.write(
    `Wrote ${jwksFile} and ${privateKeyFile} (kid ${keyFields.kid})\n`,
  );
}

/**
 * @param {string | undefined} role
 * @param {string} sub
 */
async function printToken(role, sub) {
  if (role === undefined || !ROLES.includes(role)) {
    throw new Error(`Usage: pnpm token:dev <${ROLES.join('|')}> [sub]`);
  }
  const privateJwk = privateJwkSchema.parse(
    JSON.parse(await readFile(privateKeyFile, 'utf8')),
  );
  const token = await new SignJWT({ role })
    .setProtectedHeader({ alg: 'ES256', kid: privateJwk.kid })
    .setSubject(sub)
    .setIssuer(requireEnv('AUTH_ISSUER'))
    .setAudience(requireEnv('AUTH_AUDIENCE'))
    .setIssuedAt()
    .setExpirationTime(`${String(LIFETIME_SECONDS)}s`)
    .sign(await importJWK(privateJwk, 'ES256'));
  process.stdout.write(`${token}\n`);
}

const [command, ...args] = process.argv.slice(2);
if (command === 'keys') {
  await writeKeys();
} else if (command === 'token') {
  await printToken(args[0], args[1] ?? `dev-${args[0] ?? 'user'}`);
} else {
  throw new Error('Usage: dev-keys.mjs keys | token <role> [sub]');
}
