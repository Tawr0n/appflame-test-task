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
import { createTestApp } from './support/app.js';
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

const now = () => Math.floor(Date.now() / 1000);
const customer = { sub: 'u-customer', role: 'customer' };

function unsignedToken(header: object, payload: object): string {
  const encode = (part: object) =>
    base64url.encode(new TextEncoder().encode(JSON.stringify(part)));
  return `${encode(header)}.${encode(payload)}.`;
}

/** Each case builds an `Authorization` header the app must reject. */
const BAD_CREDENTIALS: [string, () => Promise<string>][] = [
  [
    'an expired token',
    async () =>
      `Bearer ${await tokenFor(customer, { issuedAt: now() - 600, lifetimeSeconds: 120 })}`,
  ],
  [
    'a token from a foreign issuer',
    async () =>
      `Bearer ${await tokenFor(customer, { issuer: 'https://evil.test' })}`,
  ],
  [
    'a token for a foreign audience',
    async () => `Bearer ${await tokenFor(customer, { audience: 'billing' })}`,
  ],
  [
    'a token without a kid',
    async () => `Bearer ${await tokenFor(customer, { kid: null })}`,
  ],
  [
    'a token with an unknown kid',
    async () => `Bearer ${await tokenFor(customer, { kid: 'other-key' })}`,
  ],
  [
    'a token signed by another key',
    async () => {
      const { privateKey } = await generateKeyPair('ES256', {
        extractable: true,
      });
      const privateJwk = await exportJWK(privateKey);
      return `Bearer ${await tokenFor(customer, { privateJwk })}`;
    },
  ],
  [
    'an unsigned token (alg: none)',
    () =>
      Promise.resolve(
        `Bearer ${unsignedToken(
          { alg: 'none', kid: TEST_KID },
          {
            ...customer,
            iss: TEST_ISSUER,
            aud: TEST_AUDIENCE,
            iat: now(),
            exp: now() + 60,
          },
        )}`,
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
      const token = await new SignJWT(customer)
        .setProtectedHeader({ alg: 'HS256', kid: TEST_KID })
        .setIssuer(TEST_ISSUER)
        .setAudience(TEST_AUDIENCE)
        .setIssuedAt()
        .setExpirationTime('1m')
        .sign(secret);
      return `Bearer ${token}`;
    },
  ],
  [
    'a token without a role',
    async () => `Bearer ${await tokenFor({ sub: 'u-customer' })}`,
  ],
  [
    'a token with an unknown role',
    async () =>
      `Bearer ${await tokenFor({ sub: 'u-customer', role: 'admin' })}`,
  ],
  [
    'a token issued in the future',
    async () =>
      `Bearer ${await tokenFor(customer, { issuedAt: now() + 365 * 24 * 60 * 60 })}`,
  ],
  [
    'a token that lives longer than 5 minutes',
    async () =>
      `Bearer ${await tokenFor(customer, { lifetimeSeconds: 5 * 60 + 1 })}`,
  ],
  [
    'credentials that are not a bearer token',
    () => Promise.resolve('Basic dTpw'),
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
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/products',
    });

    expect(response.statusCode).toBe(401);
    expect(response.headers['www-authenticate']).toBe('Bearer realm="orders"');
    expect(response.headers['content-type']).toMatch(
      /^application\/problem\+json/,
    );
    expect(response.json()).toEqual(UNAUTHORIZED_BODY);
  });

  it.each(BAD_CREDENTIALS)(
    'rejects %s as an invalid token',
    async (_name, authorization) => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/products',
        headers: { authorization: await authorization() },
      });

      expect(response.statusCode).toBe(401);
      expect(response.headers['www-authenticate']).toBe(
        'Bearer realm="orders", error="invalid_token"',
      );
      expect(response.json()).toEqual(UNAUTHORIZED_BODY);
    },
  );

  it('accepts a token that lives up to 1 hour when AUTH_DEV_KEYS is true', async () => {
    const devApp = await createTestApp({ AUTH_DEV_KEYS: 'true' });
    try {
      const token = await tokenFor(customer, { lifetimeSeconds: 60 * 60 });

      const response = await devApp.inject({
        method: 'GET',
        url: '/api/v1/products',
        headers: bearer(token),
      });

      expect(response.statusCode).toBe(200);
    } finally {
      await devApp.close();
    }
  });
});
