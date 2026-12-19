# The service verifies an asymmetrically signed JWT minted at the edge

Callers are identified by a short-lived JWT that the monolith mints from its own session at the edge (nginx `auth_request`) and nginx forwards as `Authorization: Bearer`. The service verifies it itself with `jose`: ES256 only, public keys from a JWKS file (`AUTH_JWKS_FILE`, `kid` required), `iss`, `aud`, `exp`, `iat` required, token age at most 5 minutes. The service holds no private key, so a compromised service cannot mint a Staff token, and it knows nothing about PHP sessions. The browser never sees the JWT: it keeps only the monolith's HttpOnly session cookie.

## Considered Options

- **Trusted `X-User-*` headers from the proxy**: anyone who reaches the service directly can claim to be Staff.
- **HS256 with a shared secret**: the simplest key, but every verifier can also mint tokens, and rotation needs both sides deployed at once.
- **RS256**: equally sound; ES256 was picked for shorter tokens and keys. Switching changes one allow-list entry and the issuer's key.
- **The service reads the monolith's session store**: couples the service to PHP's session format and storage.
- **JWT kept in the SPA (access + refresh tokens)**: readable by any XSS, logout is not immediate, and the monolith would have to become an OAuth server.
- **`@nestjs/jwt` / `passport-jwt` / `@fastify/jwt`**: the first two wrap `jsonwebtoken` (no JWKS), the third lives outside Nest's guards and DI.

## Consequences

- One role per token (`role: "customer" | "staff"`); a Staff member ordering for themselves gets a Customer token from the storefront.
- In development a one-shot compose service `keys` generates a key pair into a volume and mints tokens (`kid` = `dev-…`). For the host dev loop without Docker, `pnpm keys:dev` and `pnpm token:dev` do the same into the git-ignored `keys/`. Dev mode is one explicit flag, `AUTH_DEV_KEYS=true`, set only in compose and the local `.env`: without it the app refuses to start with a `dev-` key and caps token age at 5 minutes; with it, at 1 hour. It is not tied to `NODE_ENV`, because compose runs the production image. In production the issuer's private key lives in a KMS and the service moves to the monolith's remote JWKS (`createRemoteJWKSet`), a one-line change.
- Logout reaches the service only when the edge's cache of the `auth_request` answer (60 s) expires; there is no token revocation.
