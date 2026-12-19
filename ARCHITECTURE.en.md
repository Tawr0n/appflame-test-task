# Architecture note: orders service

🇺🇦 [Українська](ARCHITECTURE.md) · 🇬🇧 **English** · 🇪🇸 [Español](ARCHITECTURE.es.md)

## Context

The orders service is the first strangler-fig slice of the PHP monolith: it sits behind the monolith's nginx with path-prefix routing and has its own Postgres. This note is an overview; the "why" behind each decision is recorded in the [ADRs](docs/adr/).

```mermaid
flowchart LR
  B[Browser: React SPA] --> N[nginx]
  N -->|"/api/v1/orders*, /api/v1/products"| S[orders service]
  N -->|everything else| M[PHP monolith]
  S --> P[(Postgres)]
  S -.->|outbox| Q[broker]
  Q -.-> M
```

## Scaling

- Instances are stateless and take their config from env, so the service scales with horizontal replicas behind nginx.
- Postgres is the bottleneck: pool size × replicas ≤ `max_connections`, then PgBouncer → read replicas ([ADR 0003](docs/adr/0003-postgres-with-drizzle.md)) → time partitioning of `orders`, in that order.
- Keyset pagination over an index keeps response time flat even on deep pages.
- Safe rollout: readiness flips to `503` before requests drain, migrations run as a separate job before the rollout, and in Kubernetes the process runs under `tini`/init.
- _Described only (designed, not built):_ metrics (RED, p95 latency, pool saturation) and rate limiting at nginx.

## PHP monolith

- nginx routes `/api/v1/orders*` and `/api/v1/products` to the service, and everything else to the monolith.
- Auth: the browser holds only the monolith's session cookie. Through `auth_request`, nginx gets a short ES256 JWT ([ADR 0008](docs/adr/0008-service-verifies-asymmetric-jwt-from-the-edge.md)) from the monolith and caches it for 60 s, so a logout reaches the service within a minute. CSRF is handled by the required `X-Requested-With: fetch` header, checked at the edge.
- There are no shared tables. _Described only:_ the monolith learns about changes through outbox → broker, or through CDC if the PHP code can't change.
- If Orders already live in PHP, the move goes: nginx route → data sync → remove the legacy path.

## React SPA

- Same origin, so no CORS is needed; the JWT never reaches the browser; for CSRF, see "PHP monolith".
- A typed client is generated from the committed `openapi.json` (OpenAPI 3.0, [ADR 0007](docs/adr/0007-zod-with-nest-standard-schema-validation.md)), which CI checks for drift. For example, `openapi-typescript` + `openapi-fetch`; none of this is built.
- RFC 9457 `422` with JSON Pointers maps onto form fields, and the cursor maps onto an infinite list (e.g. TanStack Query `useInfiniteQuery`).
- Versioning: `/v1` in the path, and additive changes do not bump it. So response objects in `openapi.json` are open ([ADR 0009](docs/adr/0009-open-response-objects-closed-request-bodies.md)), and the client ignores fields it does not know.
- _Described only, the first extension:_ an idempotency key per "place order" submit.

## AI tools

Development follows the flow from [Matt Pocock's skills](https://github.com/mattpocock/skills): `/wayfinder` (running `/grilling` + `/domain-modeling`, with `/research` subagents) → `/to-spec` → `/to-tickets` → `/implement` per ticket, each in its own worktree and PR, driven by `/tdd` → `/spec-review` + Claude Code's `/code-review` on every PR before merge → `/pr` writes the PR body → merge → `/retro` after the build and after any ticket that went sideways.

AI proposes options and researches primary sources, and the developer makes every decision; decisions that are hard to reverse are recorded as ADRs.
