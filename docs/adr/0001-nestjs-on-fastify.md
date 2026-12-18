# NestJS on the Fastify adapter, built with tsc

The service is written in TypeScript on Node.js 26 LTS with NestJS 12. The brief allows Python, Node.js or Go. We chose TypeScript because the author is most fluent in it and it is the same language as the React SPA. We chose NestJS because its modules, controllers and DI container give the codebase a clear structure that a PHP (Symfony/Laravel) team recognises, and `Test.createTestingModule` makes dependencies easy to swap in tests. To offset Nest's main cost, a heavier runtime, it runs on the Fastify adapter instead of the default Express one.

## Considered Options

- **Plain Fastify 5**: the lightest and fastest option, with validation, OpenAPI and `inject()` testing built in. Rejected because without a framework we would have to design the structure and DI ourselves.
- **Hono**: built for edge runtimes. On Node it runs through an adapter, and edge deployment is out of scope.
- **Express 5**: the most familiar option, but validation, OpenAPI and typed input are not built in, and it is the slowest of the three.
- **Native Node type stripping (`node src/main.ts`)**: rejected because it does not emit decorator metadata, so Nest's DI would inject `undefined`.

## Consequences

- A build step is required. We use `tsc` through `nest build` rather than SWC: it reliably emits decorator metadata, and SWC's speed gain does not matter at this size.
- `@nestjs/swagger` emits OpenAPI 3.0, not 3.1.
- Nest 12 packages are ESM-only, so the app is ESM.
