import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import type { AuthUser } from './auth-user.js';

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
