# Nota de arquitectura: orders service

🇺🇦 [Українська](ARCHITECTURE.md) · 🇬🇧 [English](ARCHITECTURE.en.md) · 🇪🇸 **Español**

## Contexto

El orders service es la primera porción strangler-fig del monolito PHP: está detrás del nginx del monolito, con enrutamiento por prefijo de ruta, y tiene su propio Postgres. Esta nota da una visión general; el «porqué» de cada decisión está en los [ADR](docs/adr/).

```mermaid
flowchart LR
  B[Browser: React SPA] --> N[nginx]
  N -->|"/api/v1/orders*, /api/v1/products"| S[orders service]
  N -->|everything else| M[PHP monolith]
  S --> P[(Postgres)]
  S -.->|outbox| Q[broker]
  Q -.-> M
```

## Escalado

- Las instancias son stateless y toman la configuración del env, así que el servicio escala con réplicas horizontales detrás de nginx.
- El cuello de botella es Postgres: tamaño del pool × réplicas ≤ `max_connections`, y después, por orden, PgBouncer → read replicas ([ADR 0003](docs/adr/0003-postgres-with-drizzle.md)) → particionado temporal de `orders`.
- La keyset pagination sobre un índice mantiene el tiempo de respuesta estable incluso en páginas profundas.
- Rollout seguro: readiness pasa a `503` antes de drenar las peticiones, las migraciones se ejecutan como un job aparte antes del rollout y, en Kubernetes, el proceso corre bajo `tini`/init.
- _Solo descrito (diseñado, pero no construido):_ métricas (RED, p95 latency, saturación del pool) y rate limiting en nginx.

## Monolito PHP

- nginx envía `/api/v1/orders*` y `/api/v1/products` al servicio, y todo lo demás al monolito.
- Auth: el navegador solo guarda la session cookie del monolito. Mediante `auth_request`, nginx obtiene del monolito un JWT ES256 corto ([ADR 0008](docs/adr/0008-service-verifies-asymmetric-jwt-from-the-edge.md)) y lo cachea 60 s, así que un logout llega al servicio en menos de un minuto. El CSRF lo resuelve la cabecera obligatoria `X-Requested-With: fetch`, que se comprueba en el edge.
- No hay tablas compartidas. _Solo descrito:_ el monolito se entera de los cambios mediante outbox → broker, o mediante CDC si el código PHP no se puede cambiar.
- Si los Orders ya viven en PHP, la transición sigue este orden: ruta en nginx → sincronización de datos → eliminación de la ruta legacy.

## React SPA

- Mismo origin, así que no hace falta CORS; el JWT nunca llega al navegador; sobre el CSRF, véase «Monolito PHP».
- Un cliente tipado se genera a partir del `openapi.json` (OpenAPI 3.0, [ADR 0007](docs/adr/0007-zod-with-nest-standard-schema-validation.md)) versionado en el repositorio, cuyo drift comprueba la CI. Por ejemplo, `openapi-typescript` + `openapi-fetch`; nada de esto está construido.
- Un `422` RFC 9457 con JSON Pointers se corresponde con los campos del formulario, y el cursor con una lista infinita (por ejemplo, TanStack Query `useInfiniteQuery`).
- Versionado: `/v1` en la ruta, y los additive changes no lo incrementan. Por eso los objetos de respuesta en `openapi.json` son abiertos ([ADR 0009](docs/adr/0009-open-response-objects-closed-request-bodies.md)), y el cliente ignora los campos que no conoce.
- _Solo descrito, la primera extensión:_ una idempotency key por cada envío de «place order».

## Herramientas de AI

El desarrollo sigue el flujo de las [skills de Matt Pocock](https://github.com/mattpocock/skills): `/wayfinder` (que ejecuta `/grilling` + `/domain-modeling`, con subagents `/research`) → `/to-spec` → `/to-tickets` → `/implement` por ticket, cada uno en su propio worktree y PR, guiado por `/tdd` → `/spec-review` + `/code-review` de Claude Code en cada PR antes del merge → `/pr` redacta la descripción del PR → merge → `/retro` después del build y después de cada ticket que se torció.

La AI propone opciones e investiga fuentes primarias, y el desarrollador toma cada decisión; las decisiones difíciles de revertir se registran como ADR.
