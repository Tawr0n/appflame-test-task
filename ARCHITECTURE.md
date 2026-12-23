# Архітектурна нотатка: orders service

🇺🇦 **Українська** · 🇬🇧 [English](ARCHITECTURE.en.md) · 🇪🇸 [Español](ARCHITECTURE.es.md)

## Контекст

Orders service є першим strangler-fig зрізом PHP-моноліту: він стоїть за nginx моноліту з маршрутизацією за префіксом шляху й має власну Postgres. Ця нотатка дає огляд, а «чому» для кожного рішення записано в [ADR](docs/adr/).

```mermaid
flowchart LR
  B[Browser: React SPA] --> N[nginx]
  N -->|"/api/v1/orders*, /api/v1/products"| S[orders service]
  N -->|everything else| M[PHP monolith]
  S --> P[(Postgres)]
  S -.->|outbox| Q[broker]
  Q -.-> M
```

## Масштабування

- Інстанси stateless, конфігурація береться з env, тож сервіс масштабується горизонтальними репліками за nginx.
- Вузьке місце — Postgres: розмір пулу × кількість реплік ≤ `max_connections`, а далі по черзі PgBouncer → read replicas ([ADR 0003](docs/adr/0003-postgres-with-drizzle.md)) → партиціювання `orders` за часом.
- Keyset pagination по індексу тримає час відповіді рівним навіть на глибоких сторінках.
- Безпечний rollout: readiness перемикається на `503` до drain запитів, міграції запускаються окремим job перед rollout, а в Kubernetes процес працює під `tini`/init.
- _Лише описано (спроєктовано, але не збудовано):_ метрики (RED, p95 latency, насичення пулу) і rate limiting на nginx.

## PHP-моноліт

- nginx спрямовує `/api/v1/orders*` і `/api/v1/products` у сервіс, а все інше — в моноліт.
- Auth: браузер тримає лише session cookie моноліту. nginx через `auth_request` отримує від моноліту короткий ES256 JWT ([ADR 0008](docs/adr/0008-service-verifies-asymmetric-jwt-from-the-edge.md)) і кешує його на 60 с, тож logout доходить до сервісу протягом хвилини. CSRF закриває обов'язковий заголовок `X-Requested-With: fetch`, який перевіряє edge.
- Спільних таблиць немає. _Лише описано:_ моноліт дізнається про зміни через outbox → broker або через CDC, якщо PHP-код змінювати не можна.
- Якщо Orders уже живуть у PHP, перехід іде так: маршрут у nginx → синхронізація даних → видалення legacy-шляху.

## React SPA

- Той самий origin, тому CORS не потрібен; JWT ніколи не потрапляє в браузер; про CSRF див. розділ «PHP-моноліт».
- Типізований клієнт генерується із закоміченого `openapi.json` (OpenAPI 3.0, [ADR 0007](docs/adr/0007-zod-with-nest-standard-schema-validation.md)), який CI перевіряє на drift. Робочий приклад із `openapi-typescript` + `openapi-fetch`, nginx і PHP-заглушкою лежить у [`demo/`](demo/README.md).
- `422` у форматі RFC 9457 з JSON Pointers лягає на поля форми, а cursor — на нескінченний список (наприклад, TanStack Query `useInfiniteQuery`).
- Версіонування: `/v1` у шляху, additive changes версію не підвищують. Тому об'єкти відповідей у `openapi.json` відкриті ([ADR 0009](docs/adr/0009-open-response-objects-closed-request-bodies.md)), а клієнт ігнорує невідомі поля.
- _Лише описано, перше розширення:_ idempotency key на кожне надсилання «place order».

## AI-інструменти

Розробка йде за flow зі [skills Matt Pocock](https://github.com/mattpocock/skills): `/wayfinder` (запускає `/grilling` + `/domain-modeling`, із subagents `/research`) → `/to-spec` → `/to-tickets` → `/implement` на кожен ticket, у власному worktree і PR, через `/tdd` → `/spec-review` + `/code-review` від Claude Code на кожному PR перед merge → `/pr` пише опис PR → merge → `/retro` після збірки й після кожного ticket, що пішов не за планом.

AI пропонує варіанти й досліджує першоджерела, а кожне рішення ухвалює розробник; рішення, які важко відкотити, записано як ADR.
