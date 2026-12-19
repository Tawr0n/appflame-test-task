# syntax=docker/dockerfile:1

# pnpm at the version pinned in package.json's `packageManager`.
FROM node:26.14-trixie-slim AS base
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN npm install --global "pnpm@$(node -p "require('./package.json').packageManager.split('@')[1]")"

# Every dependency, for the build. The store lives in a cache mount, so a
# changed lockfile downloads only what changed.
FROM base AS deps
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store

FROM deps AS build
COPY . .
RUN pnpm build

FROM base AS prod-deps
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --prod --store-dir /pnpm/store

# A clean image without pnpm: the compiled app, its production dependencies,
# the migrations and the dev-keys tool for compose's `keys` service.
FROM node:26.14-trixie-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY drizzle ./drizzle
COPY scripts/dev-keys.mjs ./scripts/
# A named volume mounted here starts with this owner, so `node` can write
# the dev keys into it.
RUN mkdir keys && chown node:node keys
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
