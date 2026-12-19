import { Inject, Injectable } from '@nestjs/common';
import {
  createLocalJWKSet,
  type JSONWebKeySet,
  type JWTVerifyGetKey,
  jwtVerify,
} from 'jose';
import { z } from 'zod';
import { ENV, type Env } from '../config/env.js';
import type { AuthUser } from './auth-user.js';
import { Role } from './role.js';

/** DI token for the JWKS that verifies identity tokens. */
export const AUTH_JWKS = Symbol('AUTH_JWKS');

const ALGORITHMS = ['ES256'];
const CLOCK_TOLERANCE_SECONDS = 30;
const MAX_LIFETIME_SECONDS = 5 * 60;
const MAX_DEV_LIFETIME_SECONDS = 60 * 60;
const DEV_KID_PREFIX = 'dev-';

const claimsSchema = z.object({
  sub: z.string().min(1),
  role: z.enum(Role),
  // `jwtVerify` already requires both; the schema makes them typed.
  iat: z.number(),
  exp: z.number(),
});

/** Why a token was rejected. Logged only; the client never sees it. */
export class InvalidTokenError extends Error {}

/**
 * Verifies the ES256 identity tokens the monolith mints at the edge
 * (ADR 0008).
 */
@Injectable()
export class TokenVerifierService {
  private readonly getKey: JWTVerifyGetKey;
  private readonly maxLifetimeSeconds: number;

  constructor(
    @Inject(AUTH_JWKS) jwks: JSONWebKeySet,
    @Inject(ENV) private readonly env: Env,
  ) {
    const devKid = jwks.keys.find((key) => key.kid?.startsWith(DEV_KID_PREFIX));
    if (devKid && !env.AUTH_DEV_KEYS) {
      // Thrown while Nest builds the module, so the app does not start.
      throw new Error(
        `The JWKS holds the development key "${String(devKid.kid)}", but AUTH_DEV_KEYS is not "true"`,
      );
    }

    const keySet = createLocalJWKSet(jwks);
    // Without a `kid`, jose falls back to the only key of a matching type;
    // we require the token to name its key.
    this.getKey = (header, token) => {
      if (header.kid === undefined) {
        throw new InvalidTokenError('The token has no "kid" header');
      }
      return keySet(header, token);
    };
    this.maxLifetimeSeconds = env.AUTH_DEV_KEYS
      ? MAX_DEV_LIFETIME_SECONDS
      : MAX_LIFETIME_SECONDS;
  }

  /** Throws `InvalidTokenError` or a jose error for any bad token. */
  async verify(token: string): Promise<AuthUser> {
    const { payload } = await jwtVerify(token, this.getKey, {
      algorithms: ALGORITHMS,
      issuer: this.env.AUTH_ISSUER,
      audience: this.env.AUTH_AUDIENCE,
      requiredClaims: ['exp', 'iat'],
      clockTolerance: CLOCK_TOLERANCE_SECONDS,
      // jose rejects an `iat` in the future only when this is set. Without
      // it, a token dated a year ahead passes the `exp - iat` check below
      // and stays valid for a year.
      maxTokenAge: this.maxLifetimeSeconds,
    });

    const claims = claimsSchema.safeParse(payload);
    if (!claims.success) {
      throw new InvalidTokenError(
        `Invalid claims: ${z.prettifyError(claims.error)}`,
      );
    }
    const { sub, role, iat, exp } = claims.data;
    if (exp - iat > this.maxLifetimeSeconds) {
      throw new InvalidTokenError(
        `The token lives ${String(exp - iat)} s, more than ${String(this.maxLifetimeSeconds)} s`,
      );
    }

    return { id: sub, role };
  }
}
