import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { UnauthorizedChallengeException } from './challenge.exception.js';
import {
  PROBLEM_JSON_MEDIA_TYPE,
  type ProblemDetails,
  problemType,
  statusTitle,
} from './problem-details.js';

const INTERNAL_ERROR_DETAIL = 'An unexpected error occurred.';
// `getStatus()` returns a plain number, so compare against a number.
const INTERNAL_SERVER_ERROR: number = HttpStatus.INTERNAL_SERVER_ERROR;

/**
 * Turns every error, Nest's and our own, into RFC 9457 Problem Details.
 * Internal errors become a `500` without a stack trace; the stack is logged.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();

    const isHttpException = exception instanceof HttpException;
    const status = isHttpException
      ? exception.getStatus()
      : INTERNAL_SERVER_ERROR;
    const isInternalError = status === INTERNAL_SERVER_ERROR;

    // A deliberate HttpException such as readiness's 503 is expected and
    // already logged where it is thrown; only internal errors need a stack.
    if (isInternalError) {
      this.logger.error(
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const problem: ProblemDetails = {
      type: problemType(status),
      title: statusTitle(status),
      status,
      // A deliberate HttpException carries a message meant for the client;
      // anything else may leak internals.
      detail:
        isHttpException && !isInternalError
          ? exception.message
          : INTERNAL_ERROR_DETAIL,
      instance: request.url,
    };

    if (exception instanceof UnauthorizedChallengeException) {
      void reply.header('www-authenticate', exception.challenge);
    }

    void reply
      .status(status)
      .header('content-type', PROBLEM_JSON_MEDIA_TYPE)
      .send(problem);
  }
}
