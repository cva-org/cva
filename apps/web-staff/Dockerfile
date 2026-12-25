# syntax=docker/dockerfile:1.20
# Build context is the repo root.
ARG NODE_IMAGE=node:24.22-alpine

FROM ${NODE_IMAGE} AS base
# Keep in step with packageManager in package.json.
ARG PNPM_VERSION=12.21.0
ENV LEFTHOOK=0 TURBO_TELEMETRY_DISABLED=1 NEXT_TELEMETRY_DISABLED=1
RUN npm install --global --no-audit --no-fund pnpm@${PNPM_VERSION}
WORKDIR /repo

# Keeps only @app/web-staff and the workspace packages it depends on.
FROM base AS pruner
COPY . .
RUN pnpm dlx turbo@2.11.17 prune @app/web-staff --docker

# Installs from package.json files only, so source edits keep this layer cached.
FROM base AS deps
COPY --from=pruner /repo/out/json/ ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm/store

FROM deps AS build
COPY --from=pruner /repo/out/full/ ./
# Root files are not workspace packages, so prune drops them.
COPY --from=pruner /repo/tsconfig.*.json ./
# The build generates the API client from these files.
COPY --from=pruner /repo/apps/api/openapi ./apps/api/openapi
# `public` is optional in Next, but the runner stage copies it.
RUN mkdir -p apps/web-staff/public
RUN pnpm exec turbo run build --filter=@app/web-staff

# Settings are read at run time, so one image runs in every environment.
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=4002
# Owned by node so Next can write its cache.
COPY --from=build --chown=node:node /repo/apps/web-staff/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web-staff/.next/static ./apps/web-staff/.next/static
COPY --from=build --chown=node:node /repo/apps/web-staff/public ./apps/web-staff/public
USER node
EXPOSE ${PORT}
# Any answer below 500 means Next is serving; the path does not exist on purpose, so the API is not called.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --start-interval=2s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/_healthz`).then((r) => process.exit(r.status < 500 ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/web-staff/server.js"]
