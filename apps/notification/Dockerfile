# syntax=docker/dockerfile:1.20
# Build context is the repo root.
ARG NODE_IMAGE=node:24.22-alpine

FROM ${NODE_IMAGE} AS base
# Keep in step with packageManager in package.json.
ARG PNPM_VERSION=12.21.0
ENV LEFTHOOK=0 TURBO_TELEMETRY_DISABLED=1 NEXT_TELEMETRY_DISABLED=1
RUN npm install --global --no-audit --no-fund pnpm@${PNPM_VERSION}
WORKDIR /repo

# Keeps only @app/notification and the workspace packages it depends on.
FROM base AS pruner
COPY . .
RUN pnpm dlx turbo@2.11.17 prune @app/notification --docker

# Installs from package.json files only, so source edits keep this layer cached.
FROM base AS deps
COPY --from=pruner /repo/out/json/ ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm/store

FROM deps AS build
COPY --from=pruner /repo/out/full/ ./
# Root files are not workspace packages, so prune drops them.
COPY --from=pruner /repo/tsconfig.*.json ./
RUN pnpm exec turbo run build --filter=@app/notification
# Production dependencies only, with the workspace packages copied in.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm --filter @app/notification --prod deploy --ignore-scripts --store-dir /pnpm/store /deploy

FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=3002
COPY --from=build /deploy ./
USER node
EXPOSE ${PORT}
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --start-interval=2s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT}/health" || exit 1
# Migrations run in their own image (packages/database/Dockerfile) before this one starts.
CMD ["node", "dist/main.js"]
