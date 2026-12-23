# Демо: сервіс за nginx, PHP і React

Робочий зріз інтеграції, описаної в
[архітектурній нотатці](../ARCHITECTURE.md): React SPA → nginx →
PHP-заглушка моноліту → orders service. Сервіс від демо не залежить: папку
можна видалити.

## Запуск

Потрібен лише Docker. З кореня репозиторію:

```bash
docker compose -f demo/compose.yaml up --build
```

Відкрий <http://127.0.0.1:8080>. Інший порт: `DEMO_PORT=8090` перед командою.
Демо має власні контейнери й базу, тож може працювати поруч зі звичайним
`docker compose up`.

Зупинити й видалити дані демо:

```bash
docker compose -f demo/compose.yaml down --volumes
```

## Сценарій

1. Увійди як **Customer c-1**, додай товари й натисни **Замовити**: новий
   Order має статус `Pending`.
2. Вийди та увійди як **Staff s-1**. Натисни **Pay**: статус стане `Paid`.
3. Натисни **Ship × 2**. Браузер надсилає два однакові запити паралельно:
   один отримує `200`, другий `409`.
4. Натисни **Deliver**: `Delivered`, кінцевий статус.
5. Під статусом видно час кожного переходу, а для `Cancelled` ще й хто
   скасував. Кнопки над таблицею фільтрують за статусом.
6. Створи понад 5 Orders і натисни **Показати ще**: наступна сторінка
   завантажується за `cursor`.

Щоб бачити обидві ролі одночасно, відкрий другу в приватному вікні: список
оновлюється кожні 3 с.

Гонку закриває conditional `UPDATE`
([ADR 0004](../docs/adr/0004-status-transitions-as-conditional-update.md)).
Яка перевірка спрацювала, видно з тексту `409`:

- `The Order changed status before it could be shipped.`: обидва запити
  прочитали `paid`, і другий програв на `UPDATE`. Це справжня гонка.
- `A Shipped Order cannot be shipped.`: другий запит прочитав Order уже
  після першого `UPDATE`, тож відмовила таблиця переходів.

Після паузи частіше трапляється другий текст, а якщо повторити **Ship × 2**
на іншому Order одразу, то перший.

## Як проходить запит

```mermaid
sequenceDiagram
  participant B as Browser
  participant N as nginx
  participant M as PHP monolith
  participant S as orders service
  B->>N: POST /api/v1/orders/{id}/ship, session cookie
  N->>M: auth_request (кеш 60 с)
  M-->>N: 200, X-Identity-Token: JWT
  N->>S: Authorization: Bearer JWT, без cookie
  S-->>B: 200 або 409
```

- **JWT не потрапляє в браузер.** Там лише `HttpOnly` cookie моноліту
  ([ADR 0008](../docs/adr/0008-service-verifies-asymmetric-jwt-from-the-edge.md)).
- **CSRF.** nginx відхиляє запис без `X-Requested-With: fetch` з `403`.
- **Сервіс не опубліковано назовні:** шлях до нього лише через nginx.
- **Типи SPA** генеруються з [`openapi.json`](../openapi.json) під час
  збірки, тож зміна контракту, несумісна з кодом SPA, її ламає.

## Чим демо відрізняється від production

- Вхід без пароля, користувачі задані в коді.
- Сесії PHP лежать у файлах контейнера.
- Ключ для розробки, `AUTH_DEV_KEYS=true`, HTTP без TLS.
- Після logout уже виданий токен діє в кеші nginx до 60 с. Це свідомий
  компроміс з ADR 0008, а не особливість демо.

## Що де лежить

| Шлях                    | Що це                                                                  |
| ----------------------- | ---------------------------------------------------------------------- |
| `web/`                  | SPA: Vite, React, TanStack Query, `openapi-fetch`, Tailwind, shadcn/ui |
| `monolith/`             | PHP-заглушка: сесія та ES256 JWT (`web-token/jwt-library`)             |
| `nginx/`                | Edge: маршрути, `auth_request`, CSRF, статика SPA                      |
| `compose.yaml`          | Демо поверх кореневого `compose.yaml`                                  |
| `service.override.yaml` | Зміни до кореневого `compose.yaml`: без опублікованих портів           |

Розробка UI з hot reload, коли демо вже запущене (потрібні Node і pnpm):

```bash
cd demo/web
pnpm install
pnpm api:types
pnpm dev
```
