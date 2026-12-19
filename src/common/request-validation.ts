import {
  type ArgumentMetadata,
  Injectable,
  type Paramtype,
  StandardSchemaValidationPipe,
  type StandardSchemaValidationPipeOptions,
} from '@nestjs/common';

/**
 * Standard Schema issues, typed through Nest: `@standard-schema/spec` is
 * only Nest's own dependency.
 */
export type Issues = Parameters<
  NonNullable<StandardSchemaValidationPipeOptions['exceptionFactory']>
>[0];
export type Issue = Issues[number];

/**
 * A request part failed its schema. `type` says which part, so the
 * Problem Details filter can answer `422` for the body and `400` for the
 * query and path. `parameter` is the one a schema was bound to, as in
 * `@Param('id', { schema })`; its issues have an empty path.
 */
export class RequestValidationError extends Error {
  constructor(
    readonly type: Paramtype,
    readonly issues: Issues,
    readonly parameter?: string,
  ) {
    super(`The request ${type} failed validation`);
  }
}

/** Carries the raw issues from `exceptionFactory` to `transform`. */
class SchemaIssues {
  constructor(readonly issues: Issues) {}
}

/**
 * Nest's built-in Standard Schema pipe, with each failure tagged with the
 * request part it came from (ADR 0007). Registered globally via `APP_PIPE`.
 */
@Injectable()
export class RequestValidationPipe extends StandardSchemaValidationPipe {
  constructor() {
    super({ exceptionFactory: (issues) => new SchemaIssues(issues) });
  }

  override async transform<T = unknown>(
    value: T,
    metadata: ArgumentMetadata,
  ): Promise<T> {
    try {
      return await super.transform(value, metadata);
    } catch (error) {
      if (error instanceof SchemaIssues) {
        throw new RequestValidationError(
          metadata.type,
          error.issues,
          metadata.data,
        );
      }
      throw error;
    }
  }
}

/** An RFC 9457 `errors` entry for the request body. */
export interface BodyError {
  /** RFC 6901 JSON Pointer to the value, such as `/items/0/quantity`. */
  pointer: string;
  detail: string;
}

/** An RFC 9457 `errors` entry for a query or path parameter. */
export interface ParameterError {
  parameter: string;
  detail: string;
}

/** One entry per issue; an unknown key gets the pointer to that key. */
export function bodyErrors(issues: Issues): BodyError[] {
  return issues.flatMap((issue) => {
    const path = pathOf(issue);
    const keys = unrecognizedKeys(issue);
    const paths =
      keys === undefined ? [path] : keys.map((key) => [...path, key]);
    return paths.map((segments) => ({
      pointer: segments.map((segment) => `/${escapePointer(segment)}`).join(''),
      detail: issue.message,
    }));
  });
}

/**
 * One entry per issue. `parameter` is the name a schema was bound to, or
 * else the first path segment of a whole-query schema.
 */
export function parameterErrors(
  issues: Issues,
  parameter?: string,
): ParameterError[] {
  return issues.flatMap((issue) => {
    const keys = unrecognizedKeys(issue);
    const names = keys ?? [parameter ?? pathOf(issue)[0] ?? ''];
    return names.map((name) => ({ parameter: name, detail: issue.message }));
  });
}

function pathOf(issue: Issue): string[] {
  return (issue.path ?? []).map((segment) =>
    String(typeof segment === 'object' ? segment.key : segment),
  );
}

/**
 * Zod reports keys a `z.strictObject` does not allow as one issue on the
 * object, with the keys alongside; Standard Schema has no field for them.
 */
function unrecognizedKeys(issue: Issue): string[] | undefined {
  const { code, keys } = issue as { code?: unknown; keys?: unknown };
  return code === 'unrecognized_keys' && Array.isArray(keys)
    ? keys.map(String)
    : undefined;
}

/** RFC 6901 §3: `~` becomes `~0` and `/` becomes `~1`. */
function escapePointer(segment: string): string {
  return segment.replaceAll('~', '~0').replaceAll('/', '~1');
}
