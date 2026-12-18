import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  type ProblemDetails,
  problemType,
  statusTitle,
} from './problem-details.js';

const INTERNAL_ERROR_DETAIL = 'An unexpected error occurred.';

/**
 * Turns every error, Nest's and our own, into RFC 9457 Problem Details.
 * Unhandled errors become a `500` without a stack trace; the stack is logged.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<FastifyRequest>();
    const reply = http.getResponse<FastifyReply>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status >= 500) {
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
        exception instanceof HttpException && status !== 500
          ? exception.message
          : INTERNAL_ERROR_DETAIL,
      instance: request.url,
    };

    void reply
      .status(status)
      .header('content-type', 'application/problem+json')
      .send(problem);
  }
}
