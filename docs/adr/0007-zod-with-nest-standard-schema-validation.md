# Request validation with Zod 4 through Nest's built-in Standard Schema support

Requests are validated with Zod 4 schemas passed to Nest's own parameter decorators (`@Body({ schema })`, `@Query({ schema })`, `@Param('id', { schema })`) and checked by a thin subclass of `StandardSchemaValidationPipe` from `@nestjs/common`, registered globally. We do not use the usual NestJS style of `class-validator` DTOs with `ValidationPipe`. One schema is the runtime check, the TypeScript type (`z.infer`) and, through `@nestjs/swagger`'s Standard Schema support, the OpenAPI schema, so the three cannot drift apart. The only new dependency is `zod`.

## Considered Options

- **`class-validator` + `class-transformer` DTOs with `ValidationPipe`**: the classic Nest path with the most examples. But `class-transformer` has had no release since 2021, OpenAPI needs either the Swagger CLI plugin (which does not run in our plain `tsc` build, ADR 0001) or an `@ApiProperty` repeated on every field, decorators and field types can disagree, and errors arrive as a nested tree that has to be walked to build JSON Pointers.
- **`nestjs-zod`**: DTO classes from Zod schemas, but it does not support Nest 12, and Nest 12 already ships what it adds.
- **Valibot**: also Standard Schema, but needs `@valibot/to-json-schema` for OpenAPI; its smaller bundle does not matter on a server.
- **Fastify route schemas (Ajv, `@RouteSchema`)**: fastest, but invisible to `@nestjs/swagger`, hand-written JSON Schema kept in sync with the types, and failures bypass Nest's exception filters.

## Consequences

- `@nestjs/swagger` always converts Standard Schemas to the OpenAPI 3.0 dialect, so the spec is OpenAPI **3.0**, not 3.1.
- The built-in pipe has one status code for every parameter. The subclass tags each failure with where it came from (`body`, `query`, `param`), and the global Problem Details filter turns body failures into `422` and the rest into `400`.
