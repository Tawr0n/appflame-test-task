import type { Role } from './role.js';

/** The verified caller of a request. */
export interface AuthUser {
  /** The monolith user id, from the token's `sub`. */
  id: string;
  role: Role;
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by `AuthGuard` once the identity token is verified. */
    user?: AuthUser;
  }
}
