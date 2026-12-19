import { readFileSync } from 'node:fs';
import { type DynamicModule, Module, type Provider } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { JSONWebKeySet } from 'jose';
import { z } from 'zod';
import { ENV, type Env } from '../config/env.js';
import { AuthGuard } from './auth.guard.js';
import { RolesGuard } from './roles.guard.js';
import { AUTH_JWKS, TokenVerifier } from './token-verifier.js';

// Only the shape jose needs to pick a key; jose validates each key itself.
const jwksFileSchema = z.object({
  keys: z.array(z.looseObject({ kty: z.string() })).min(1),
});

function readJwksFile(path: string): JSONWebKeySet {
  const parsed = jwksFileSchema.safeParse(
    JSON.parse(readFileSync(path, 'utf8')),
  );
  if (!parsed.success) {
    throw new Error(
      `AUTH_JWKS_FILE ${path} is not a JWKS:\n${z.prettifyError(parsed.error)}`,
    );
  }
  return parsed.data;
}

export interface AuthModuleOptions {
  /** Replaces the key set from `AUTH_JWKS_FILE`. Tests pass their own. */
  jwks?: JSONWebKeySet;
}

@Module({})
export class AuthModule {
  static forRoot({ jwks }: AuthModuleOptions = {}): DynamicModule {
    const jwksProvider: Provider =
      jwks === undefined
        ? {
            provide: AUTH_JWKS,
            inject: [ENV],
            useFactory: (env: Env) => readJwksFile(env.AUTH_JWKS_FILE),
          }
        : { provide: AUTH_JWKS, useValue: jwks };

    return {
      module: AuthModule,
      providers: [
        jwksProvider,
        TokenVerifier,
        // Global guards run in this order: who is calling, then which role.
        { provide: APP_GUARD, useClass: AuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    };
  }
}
