# syntax=docker/dockerfile:1.20
# Build context is the repo root.
ARG NODE_IMAGE=node:24.22-alpine

FROM ${NODE_IMAGE} AS base
# Keep in step with packageManager in package.json.
ARG PNPM_VERSION=12.21.0
ENV LEFTHOOK=0 TURBO_TELEMETRY_DISABLED=1 NEXT_TELEMETRY_DISABLED=1
RUN npm install --global --no-audit --no-fund pnpm@${PNPM_VERSION}
WORKDIR /repo

# Keeps only @repo/database and the workspace packages it depends on.
FROM base AS pruner
COPY . .
RUN pnpm dlx turbo@2.11.17 prune @repo/database --docker

# Installs from package.json files only, so source edits keep this layer cached.
FROM base AS deps
COPY --from=pruner /repo/out/json/ ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm/store

FROM deps AS build
COPY --from=pruner /repo/out/full/ ./
# The Prisma CLI is a production dependency here, so only this image carries it.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm --filter @repo/database --prod deploy --ignore-scripts --store-dir /pnpm/store /deploy

# Keeps the repo layout, because prisma.config.ts points at the contract files in apps/.
FROM ${NODE_IMAGE} AS runner
WORKDIR /repo/packages/database
ENV NODE_ENV=production
COPY --from=pruner /repo/package.json /repo/tsconfig.*.json /repo/
COPY --from=build /deploy ./
COPY --from=pruner /repo/apps/api/prisma /repo/apps/api/prisma
COPY --from=pruner /repo/apps/notification/prisma /repo/apps/notification/prisma
USER node
# One-shot step: applies the pending migrations, then exits. Needs DATABASE_URL of the `migration` role.
CMD ["node_modules/.bin/prisma", "db", "migrate", "--no-advance-ref"]
