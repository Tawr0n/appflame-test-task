import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import {
  base64url,
  exportJWK,
  exportSPKI,
  generateKeyPair,
  importJWK,
  SignJWT,
} from 'jose';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { Role } from '../src/auth/role.js';
import { createTestApp } from './support/app.js';
import { getCatalog } from './support/catalog.js';
import {
  TEST_AUDIENCE,
  TEST_ISSUER,
  TEST_KID,
  bearer,
  tokenFor,
} from './support/tokens.js';

const UNAUTHORIZED_BODY = {
  type: 'https://orders.example/problems/unauthorized',
  title: 'Unauthorized',
  status: 401,
  detail: 'A valid bearer token is required.',
  instance: '/api/v1/products',
};
const INVALID_TOKEN_CHALLENGE = 'Bearer realm="orders", error="invalid_token"';

const now = () => Math.floor(Date.now() / 1000);
const customer = { sub: 'u-customer', role: Role.Customer };

function unsignedToken(header: object, payload: object): string {
  const encode = (part: object) =>
    base64url.encode(new TextEncoder().encode(JSON.stringify(part)));
  return `${encode(header)}.${encode(payload)}.`;
}

/** Each case builds a bearer token the app must reject. */
const BAD_TOKENS: [string, () => Promise<string>][] = [
  [
    'an expired token',
    () => tokenFor(customer, { issuedAt: now() - 600, lifetimeSeconds: 120 }),
  ],
  [
    'a token from a foreign issuer',
    () => tokenFor(customer, { issuer: 'https://evil.test' }),
  ],
  [
    'a token for a foreign audience',
    () => tokenFor(customer, { audience: 'billing' }),
  ],
  ['a token without a kid', () => tokenFor(customer, { kid: null })],
  [
    'a token with an unknown kid',
    () => tokenFor(customer, { kid: 'other-key' }),
  ],
  [
    'a token signed by another key',
    async () => {
      const { privateKey } = await generateKeyPair('ES256', {
        extractable: true,
      });
      return tokenFor(customer, { privateJwk: await exportJWK(privateKey) });
    },
  ],
  [
    'an unsigned token (alg: none)',
    () =>
      Promise.resolve(
        unsignedToken(
          { alg: 'none', kid: TEST_KID },
          {
            ...customer,
            iss: TEST_ISSUER,
            aud: TEST_AUDIENCE,
            iat: now(),
            exp: now() + 60,
          },
        ),
      ),
  ],
  [
    'an HS256 token signed with the public key as the secret',
    async () => {
      const publicKey = await importJWK(inject('authKeys').publicJwk, 'ES256', {
        extractable: true,
      });
      const secret = new TextEncoder().encode(
        await exportSPKI(publicKey as CryptoKey),
      );
      return new SignJWT(customer)
        .setProtectedHeader({ alg: 'HS256', kid: TEST_KID })
        .setIssuer(TEST_ISSUER)
        .setAudience(TEST_AUDIENCE)
        .setIssuedAt()
        .setExpirationTime('1m')
        .sign(secret);
    },
  ],
  ['a token without a role', () => tokenFor({ sub: 'u-customer' })],
  [
    'a token with an unknown role',
    () => tokenFor({ sub: 'u-customer', role: 'admin' }),
  ],
  [
    'a token issued in the future',
    () => tokenFor(customer, { issuedAt: now() + 365 * 24 * 60 * 60 }),
  ],
  [
    'a token that lives longer than 5 minutes',
    () => tokenFor(customer, { lifetimeSeconds: 5 * 60 + 1 }),
  ],
];

describe('identity-token verification', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects a request without a token, with no error code', async () => {
    const response = await getCatalog(app);

    expect(response.statusCode).toBe(401);
    expect(response.headers['www-authenticate']).toBe('Bearer realm="orders"');
    expect(response.headers['content-type']).toMatch(
      /^application\/problem\+json/,
    );
    expect(response.json()).toEqual(UNAUTHORIZED_BODY);
  });

  it.each(BAD_TOKENS)(
    'rejects %s as an invalid token',
    async (_name, buildToken) => {
      const response = await getCatalog(app, bearer(await buildToken()));

      expect(response.statusCode).toBe(401);
      expect(response.headers['www-authenticate']).toBe(
        INVALID_TOKEN_CHALLENGE,
      );
      expect(response.json()).toEqual(UNAUTHORIZED_BODY);
    },
  );

  it('rejects credentials that are not a bearer token as invalid', async () => {
    const response = await getCatalog(app, 'Basic dTpw');

    expect(response.statusCode).toBe(401);
    expect(response.headers['www-authenticate']).toBe(INVALID_TOKEN_CHALLENGE);
    expect(response.json()).toEqual(UNAUTHORIZED_BODY);
  });

  it('accepts a token that lives up to 1 hour when AUTH_DEV_KEYS is true', async () => {
    const devApp = await createTestApp({ AUTH_DEV_KEYS: 'true' });
    try {
      const token = await tokenFor(customer, { lifetimeSeconds: 60 * 60 });

      const response = await getCatalog(devApp, bearer(token));

      expect(response.statusCode).toBe(200);
    } finally {
      await devApp.close();
    }
  });
});
