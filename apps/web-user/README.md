# Customer web

Next.js 16 App Router, port 4000. Visitors browse movies, showtimes and cinemas; customers manage
their account. Booking is not built yet, so showtime buttons are disabled with "Booking opens soon".

## Run

```bash
cp .env.example .env.local
pnpm dev:user
```

The API must run on `API_ORIGIN` (default `http://localhost:3000`).

## Pages

| Path                                                          | Rendering                                                                     |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `/`, `/movies`, `/movies/:slug`, `/cinemas`, `/cinemas/:slug` | Data loaded on the server for each request, API answers cached for 60 seconds |
| `/showtimes`                                                  | Data loaded in the browser                                                    |
| `/login`, `/register`, `/verify-email`, `/forgot-password`    | Browser                                                                       |
| `/account`, `/account/security`                               | Browser, customers only                                                       |
| `/403` and unknown paths                                      | Error pages                                                                   |

If the API does not answer the server, the browser asks again and shows its own error message.

## Layout

- `src/app`: routes and metadata only.
- `src/features`: pages, forms and queries by topic. `features/catalog` holds the server loading.
- `src/layouts`: header, footer and the frame around every page.
- `src/api/generated`: client made by orval. Run `pnpm --filter @app/web-user api:generate`; do not edit.
- `test/router.tsx`: small router for tests that move between pages.

Shared code comes from `@repo/ui` and `@repo/web-core`.
