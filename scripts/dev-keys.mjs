// @ts-check
// Local development keys and tokens (ADR 0008), for the host dev loop and
// compose's one-shot `keys` service:
//   init                           writes a `dev-` ES256 key pair, unless
//                                  both key files already exist
//   token --role <role> --sub <id> prints a 1 h identity token
// The JWKS goes to AUTH_JWKS_FILE; the private key sits next to it. Both
// stay out of git (`keys/` is ignored) and only work with AUTH_DEV_KEYS=true.
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { parseArgs } from 'node:util';
import { exportJWK, generateKeyPair, importJWK, SignJWT } from 'jose';
import { z } from 'zod';

const ROLES = ['customer', 'staff'];
const LIFETIME_SECONDS = 60 * 60;
const USAGE = `Usage: dev-keys.mjs init | token --role <${ROLES.join('|')}> --sub <id>`;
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
const keysDir = dirname(jwksFile);
const privateKeyFile = join(keysDir, 'private.jwk.json');

/** @param {string} file */
async function exists(file) {
  try {
    await access(file);
    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}

async function init() {
  // Compose runs this on every `up`: keep the keys, so tokens minted
  // earlier stay valid. Delete the folder (or the volume) to get new ones.
  const [hasJwks, hasPrivateKey] = await Promise.all([
    exists(jwksFile),
    exists(privateKeyFile),
  ]);
  if (hasJwks && hasPrivateKey) {
    process.stdout.write(`${keysDir} already holds a key pair; keeping it\n`);
    return;
  }
  if (hasJwks || hasPrivateKey) {
    throw new Error(
      `Only one of ${jwksFile} and ${privateKeyFile} exists; delete it to get a new key pair`,
    );
  }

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

  await mkdir(keysDir, { recursive: true });
  await writeFile(jwksFile, JSON.stringify({ keys: [publicJwk] }, null, 2));
  await writeFile(privateKeyFile, JSON.stringify(privateJwk, null, 2), {
    mode: 0o600,
  });
  process.stdout.write(
    `Wrote ${jwksFile} and ${privateKeyFile} (kid ${keyFields.kid})\n`,
  );
}

/** @param {string[]} args */
async function printToken(args) {
  const { values } = parseArgs({
    args,
    options: { role: { type: 'string' }, sub: { type: 'string' } },
    strict: true,
  });
  const { role, sub } = values;
  if (role === undefined || !ROLES.includes(role) || !sub) {
    throw new Error(USAGE);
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
if (command === 'init') {
  await init();
} else if (command === 'token') {
  await printToken(args);
} else {
  throw new Error(USAGE);
}
