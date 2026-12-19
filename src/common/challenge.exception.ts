import { UnauthorizedException } from '@nestjs/common';

/**
 * A `401` that names how to authenticate. `ProblemDetailsFilter` sends
 * `challenge` as the `WWW-Authenticate` header (RFC 9110 §11.6.1).
 */
export class UnauthorizedChallengeException extends UnauthorizedException {
  constructor(
    readonly challenge: string,
    detail: string,
  ) {
    super(detail);
  }
}
