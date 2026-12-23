# syntax=docker/dockerfile:1

# Built from the repository root: the SPA's types come from openapi.json, so
# a breaking API change fails this build.
FROM node:26.14-trixie-slim AS web
WORKDIR /repo/demo/web
COPY demo/web/package.json demo/web/pnpm-lock.yaml ./
RUN npm install --global "pnpm@$(node -p "require('./package.json').packageManager.split('@')[1]")"
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY openapi.json /repo/openapi.json
COPY demo/web ./
RUN pnpm build

FROM nginx:1.30-alpine
COPY demo/nginx/default.conf /etc/nginx/conf.d/default.conf
COPY --from=web /repo/demo/web/dist /usr/share/nginx/html
