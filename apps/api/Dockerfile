FROM node:26-alpine AS base

FROM base AS pnpm-base
RUN corepack enable && corepack prepare pnpm@10.0.0 --activate

FROM pnpm-base AS build
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/codemode/package.json packages/codemode/package.json
COPY apps/api/package.json apps/api/package.json
RUN pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY packages/contracts packages/contracts
COPY packages/db packages/db
COPY packages/core packages/core
COPY packages/codemode packages/codemode
COPY apps/api apps/api
RUN pnpm --filter @envel/api... build

FROM pnpm-base AS prod-deps
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/codemode/package.json packages/codemode/package.json
COPY apps/api/package.json apps/api/package.json
RUN CI=true pnpm install --prod --frozen-lockfile
RUN mkdir -p apps/api/node_modules packages/contracts/node_modules packages/db/node_modules packages/core/node_modules packages/codemode/node_modules

FROM base AS runtime
RUN rm -rf /usr/local/lib/node_modules/npm \
    /usr/local/lib/node_modules/corepack \
    /opt/yarn-v1.22.22 \
    /usr/local/include/node \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
ENV NODE_ENV=production
ARG APP_VERSION=0.0.0-dev
ENV APP_VERSION=$APP_VERSION

COPY --chown=node:node --from=prod-deps /app/node_modules ./node_modules
COPY --chown=node:node --from=prod-deps /app/packages/contracts/node_modules ./packages/contracts/node_modules
COPY --chown=node:node --from=prod-deps /app/packages/db/node_modules ./packages/db/node_modules
COPY --chown=node:node --from=prod-deps /app/packages/core/node_modules ./packages/core/node_modules
COPY --chown=node:node --from=prod-deps /app/packages/codemode/node_modules ./packages/codemode/node_modules
COPY --chown=node:node --from=prod-deps /app/apps/api/node_modules ./apps/api/node_modules

COPY --chown=node:node --from=build /app/packages/contracts/package.json ./packages/contracts/package.json
COPY --chown=node:node --from=build /app/packages/contracts/dist ./packages/contracts/dist
COPY --chown=node:node --from=build /app/packages/db/package.json ./packages/db/package.json
COPY --chown=node:node --from=build /app/packages/db/dist ./packages/db/dist
COPY --chown=node:node --from=build /app/packages/db/drizzle ./packages/db/drizzle
COPY --chown=node:node --from=build /app/packages/core/package.json ./packages/core/package.json
COPY --chown=node:node --from=build /app/packages/core/dist ./packages/core/dist
COPY --chown=node:node --from=build /app/packages/codemode/package.json ./packages/codemode/package.json
COPY --chown=node:node --from=build /app/packages/codemode/dist ./packages/codemode/dist
COPY --chown=node:node --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --chown=node:node --from=build /app/apps/api/dist ./apps/api/dist

USER node

EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
  CMD wget -qO- http://localhost:3000/health || exit 1

CMD ["node", "apps/api/dist/index.js"]
