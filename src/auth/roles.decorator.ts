import { SetMetadata } from '@nestjs/common';
import type { Role } from './role.js';

export const ROLES = 'auth:roles';

/** Limits a route or controller to callers with one of these roles. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);
