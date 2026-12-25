# @app/api

The core service: accounts, cinemas, movies, concessions, prices and showtimes. NestJS on Express.

## Run

Copy `.env.example` to `.env`, fill in the secrets, then from the repo root:

```bash
pnpm docker:infra
pnpm db:setup
pnpm dev:be
```

The API answers under `http://localhost:3000/api/v1`, its documentation under `/docs` and the health
check under `/health`.

## Layout

- `src/modules/<name>` one folder per feature: controllers, services, repositories, `dto/`, `ports/`.
- `src/common` auth guard and decorators, response envelope, paging, sorting, OpenAPI decorators.
- `src/config` environment variables, checked at start.
- `src/openapi` builds the document and splits it per web.
- `src/modules/booking` empty answers for the two booking ports. Remove it when booking is added.

## A request

Global rate limit, body parsing, access (`@Public`, `@OptionalAuth`, `@Authenticated`,
`@RequirePermission`), route rate limits, controller guards, validation, handler, envelope. A route
without an access decorator requires a signed-in user.

## OpenAPI

`pnpm openapi:generate` writes `openapi/openapi.json` plus `user.json`, `admin.json` and `staff.json`
from the built code. It needs no database. Mark each controller with `@ApiSurface(...)`.
`pnpm openapi:compare` fails when the document drifts from `openapi/baseline.json` at the repo root.

## Tests

`pnpm test` runs unit tests. `pnpm test:int` runs `*.int.test.ts` and needs `TEST_DATABASE_URL` and
`TEST_REDIS_URL`.
