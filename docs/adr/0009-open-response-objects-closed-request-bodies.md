# Response objects are open in the OpenAPI document, request bodies are closed

Additive changes do not bump the API version, so a new response field must not break a client. Zod's `output` conversion closes every `z.object` with `additionalProperties: false`, and a client generated from, or validating against, `openapi.json` would reject the next new field. A global `standardSchemaConverter` passed to `SwaggerModule.createDocument()` therefore converts response schemas with the `additionalProperties` keyword removed from every plain `z.object`, which JSON Schema reads as open. Request bodies stay `z.strictObject`, so an unknown field there is still a `422`: the service is strict about what it accepts, and its contract leaves room for what it may send later.

## Considered Options

- **Closed response objects**: the strictest contract, but every new field becomes a breaking change for a strict client.
- **`z.looseObject` in each response schema**: visible at the call site, but `z.infer` gains `[k: string]: unknown`, so TypeScript stops catching an extra or internal field a controller returns, and a new schema can forget it.
- **Post-processing the finished document**: simple, but cannot tell a deliberate `z.strictObject` from a plain `z.object`.
- **Converting responses in `input` mode**: open objects for free, but a field with a `.default()` drops out of `required`.
- **`additionalProperties: {}` instead of removing the keyword**: the same meaning, but a client generator such as `openapi-typescript` then adds an index signature to every type.

## Consequences

- A response schema written as `z.object` is open in the contract although Zod itself strips unknown keys. A response object that must stay closed is written as `z.strictObject`.
- Clients must ignore fields they do not know.
