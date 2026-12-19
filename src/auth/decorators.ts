import {
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { AuthUser, Role } from './role.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by `AuthGuard` once the identity token is verified. */
    user?: AuthUser;
  }
}

export const IS_PUBLIC = 'auth:isPublic';

/** Opens a route or controller to callers without a token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const ROLES = 'auth:roles';

/** Limits a route or controller to callers with one of these roles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

/** The verified caller. Only on routes behind `AuthGuard`. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthUser => {
    const { user } = context.switchToHttp().getRequest<FastifyRequest>();
    if (!user) {
      throw new Error('@CurrentUser() used on a route without a caller');
    }
    return user;
  },
);
