# `as const` objects instead of TypeScript `enum`

Enumerations are `as const` objects paired with a same-named union type (`TaskStatus.Done`, `status: TaskStatus`), not TypeScript `enum`. This deliberately departs from the usual NestJS style. An `as const` object is plain JavaScript with no TypeScript-generated runtime code, and its type is a plain string union that every tool understands. It still works directly with `@IsEnum(...)` / `@IsIn(...)`, with `@ApiProperty({ enum, enumName })` and with Zod 4 `z.enum(...)`, so we lose nothing by not using `enum`.
