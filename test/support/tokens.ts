import { importJWK, type JWK, type JWTPayload, SignJWT } from 'jose';
import { inject } from 'vitest';
import type { Role } from '../../src/auth/role.js';

export const TEST_ISSUER = 'https://monolith.test';
export const TEST_AUDIENCE = 'orders';
export const TEST_KID = 'test-key';

/** The public half of the run's key pair, as the app's JWKS. */
export function testJwks(): { keys: JWK[] } {
  return { keys: [inject('authKeys').publicJwk] };
}

export interface TokenOptions {
  issuer?: string;
  audience?: string;
  /** `null` leaves the `kid` header out. */
  kid?: string | null;
  /** Seconds since the epoch. Defaults to now. */
  issuedAt?: number;
  /** Seconds after `issuedAt`. Defaults to 60. */
  lifetimeSeconds?: number;
  /** Signs with this private JWK instead of the run's key. */
  privateJwk?: JWK;
}

/**
 * Mints an ES256 token the app accepts. Each option breaks one property, so
 * a test can show which one the app rejects. `claims` is loose on purpose:
 * tests send a missing or unknown `role` too.
 */
export async function tokenFor(
  claims: { sub?: string; role?: Role | (string & {}) } & JWTPayload,
  options: TokenOptions = {},
): Promise<string> {
  const issuedAt = options.issuedAt ?? Math.floor(Date.now() / 1000);
  const kid = options.kid === undefined ? TEST_KID : options.kid;
  const key = await importJWK(
    options.privateJwk ?? inject('authKeys').privateJwk,
    'ES256',
  );

  return new SignJWT(claims)
    .setProtectedHeader(kid === null ? { alg: 'ES256' } : { alg: 'ES256', kid })
    .setIssuer(options.issuer ?? TEST_ISSUER)
    .setAudience(options.audience ?? TEST_AUDIENCE)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + (options.lifetimeSeconds ?? 60))
    .sign(key);
}

/** The `Authorization` header value for a token. */
export function bearer(token: string): string {
  return `Bearer ${token}`;
}
