import { ApiResponse } from '@nestjs/swagger';
import {
  bodyValidationProblemSchema,
  PROBLEM_JSON_MEDIA_TYPE,
  parameterValidationProblemSchema,
  problemDetailsSchema,
} from '../common/problem-details.js';
import { unknownProductsProblemSchema } from '../orders/unknown-products.exception.js';

/**
 * Every Problem Details shape the API sends, by its name under
 * `components.schemas`. `createOpenApiDocument` registers them all.
 */
export const PROBLEM_SCHEMAS = {
  ProblemDetails: problemDetailsSchema,
  BodyValidationProblem: bodyValidationProblemSchema,
  ParameterValidationProblem: parameterValidationProblemSchema,
  UnknownProductsProblem: unknownProductsProblemSchema,
};
export type ProblemSchemaName = keyof typeof PROBLEM_SCHEMAS;

export function problemSchemaRef(name: ProblemSchemaName): { $ref: string } {
  return { $ref: `#/components/schemas/${name}` };
}

/**
 * Documents an error response as `application/problem+json`. Several
 * schema names mean the response is one of them; a client tells them apart
 * by `type`.
 */
export function ApiProblemResponse(
  status: number,
  description: string,
  ...schemas: [ProblemSchemaName, ...ProblemSchemaName[]]
): MethodDecorator & ClassDecorator {
  const [only, ...others] = schemas;
  const schema =
    others.length === 0
      ? problemSchemaRef(only)
      : { oneOf: schemas.map(problemSchemaRef) };
  return ApiResponse({
    status,
    description,
    content: { [PROBLEM_JSON_MEDIA_TYPE]: { schema } },
  });
}
