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
  bodyErrors,
  parameterErrors,
  RequestValidationError,
} from './request-validation.js';
import {
  PROBLEM_JSON_MEDIA_TYPE,
  type ProblemDetails,
  problemType,
  problemTypeFor,
  statusTitle,
} from './problem-details.js';
import { ProblemException } from './problem.exception.js';

const INTERNAL_ERROR_DETAIL = 'An unexpected error occurred.';
const INVALID_BODY_DETAIL = 'The request body is invalid.';
const INVALID_PARAMETERS_DETAIL = 'The request has invalid parameters.';
// `getStatus()` returns a plain number, so compare against a number.
const INTERNAL_SERVER_ERROR: number = HttpStatus.INTERNAL_SERVER_ERROR;

/** What the filter needs to know to build a problem. */
interface ProblemParts {
  /** Defaults to the one derived from `status`. */
  type?: string;
  /** Defaults to the status text. */
  title?: string;
  status: number;
  detail: string;
  /** RFC 9457 extension members. */
  extensions?: Record<string, unknown>;
}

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

    const { type, title, status, detail, extensions } =
      this.describe(exception);

    const problem: ProblemDetails = {
      type: type ?? problemType(status),
      title: title ?? statusTitle(status),
      status,
      detail,
      instance: request.url,
      ...extensions,
    };

    if (exception instanceof UnauthorizedChallengeException) {
      void reply.header('www-authenticate', exception.challenge);
    }

    void reply
      .status(status)
      .header('content-type', PROBLEM_JSON_MEDIA_TYPE)
      .send(problem);
  }

  private describe(exception: unknown): ProblemParts {
    if (exception instanceof RequestValidationError) {
      // A body that parsed but breaks its schema is `422`; a bad query or
      // path parameter is `400` (#9).
      return exception.type === 'body'
        ? {
            status: HttpStatus.UNPROCESSABLE_ENTITY,
            detail: INVALID_BODY_DETAIL,
            extensions: { errors: bodyErrors(exception.issues) },
          }
        : {
            status: HttpStatus.BAD_REQUEST,
            detail: INVALID_PARAMETERS_DETAIL,
            extensions: {
              errors: parameterErrors(exception.issues, exception.parameter),
            },
          };
    }

    if (exception instanceof ProblemException) {
      return {
        type: problemTypeFor(exception.slug),
        title: exception.title,
        status: exception.getStatus(),
        detail: exception.message,
        extensions: exception.extensions,
      };
    }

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

    return {
      status,
      // A deliberate HttpException carries a message meant for the client;
      // anything else may leak internals.
      detail:
        isHttpException && !isInternalError
          ? exception.message
          : INTERNAL_ERROR_DETAIL,
    };
  }
}
