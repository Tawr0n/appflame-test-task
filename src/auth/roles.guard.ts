import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { ROLES } from './roles.decorator.js';
import type { Role } from './role.js';

/**
 * Enforces `@Roles()`. Runs after `AuthGuard`, so a caller here is either
 * verified or on a `@Public()` route. A wrong role is `403`, not `401`.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (roles === undefined) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<FastifyRequest>();
    if (user === undefined || !roles.includes(user.role)) {
      throw new ForbiddenException('Your role does not allow this operation.');
    }
    return true;
  }
}
