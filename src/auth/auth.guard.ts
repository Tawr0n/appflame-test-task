import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { FastifyRequest } from 'fastify';
import { UnauthorizedChallengeException } from '../common/challenge.exception.js';
import { IS_PUBLIC } from './public.decorator.js';
import {
  InvalidTokenError,
  TokenVerifierService,
} from './token-verifier.service.js';

const REALM = 'Bearer realm="orders"';
// One `detail` for every reason, so a client cannot probe which check
// failed. The reason goes to the log.
const UNAUTHORIZED_DETAIL = 'A valid bearer token is required.';
const BEARER_PATTERN = /^Bearer +(?<token>\S+) *$/i;

/**
 * Deny by default: every route needs a valid identity token unless it is
 * marked `@Public()`. The guard answers only "who is calling, in which
 * role"; ownership and transition rules stay in the services.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly logger = new Logger(AuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: TokenVerifierService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(
      IS_PUBLIC,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<FastifyRequest>();

    const header = request.headers.authorization;
    // RFC 6750 §3.1: a request without credentials gets no error code.
    if (header === undefined) {
      this.logger.log('Rejected a request without a token');
      throw new UnauthorizedChallengeException(REALM, UNAUTHORIZED_DETAIL);
    }

    try {
      const token = BEARER_PATTERN.exec(header)?.groups?.token;
      if (token === undefined) {
        throw new InvalidTokenError(
          'The Authorization header is not a bearer token',
        );
      }
      request.user = await this.verifier.verify(token);
      return true;
    } catch (error) {
      this.logger.log(`Rejected a token: ${String(error)}`);
      throw new UnauthorizedChallengeException(
        `${REALM}, error="invalid_token"`,
        UNAUTHORIZED_DETAIL,
      );
    }
  }
}
