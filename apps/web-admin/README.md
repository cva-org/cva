# web-admin

Internal web for administrators, managers and staff: cinemas, rooms and seat layouts, seat types, concessions, movies, showtimes, price lists, users and audit logs. Runs on port 4001 and is not indexed by search engines.

## Run it

From the repository root, with the API running:

```sh
cp apps/web-admin/.env.example apps/web-admin/.env.local
pnpm dev:admin
```

| Command (`pnpm --filter @app/web-admin …`) | What it does |
| --- | --- |
| `build`, `start` | Production build and server |
| `typecheck`, `lint`, `test` | Checks |
| `api:generate` | Regenerates `src/api/generated` from the OpenAPI file |

## Structure

- `src/app/` holds the routes. Each `page.tsx` only sets the title, names the permission and renders a feature component.
- `src/features/<name>/` holds the pages, dialogs, form schemas and URL search helpers of one feature.
- `src/features/admin/admin-modules.ts` lists the modules. The sidebar, the overview and the topbar title come from it.
- `src/layouts/` holds the sidebar and topbar.
- Components come from `@repo/ui`; session, API client and navigation hooks from `@repo/web-core`.

## Add a page

1. Write the page component in `src/features/<name>/`.
2. Describe it in `<name>.module.ts` and add it to `adminModules`, or to `adminRoutes` when it has no sidebar entry.
3. Add `src/app/(admin)/<path>/page.tsx` that wraps the component in `RequireAuth` with the same permission.

## Access

Any role with at least one module may sign in: administrators see everything, managers and staff see the modules their role can read. The API checks every request again. A customer account is signed out at once. The session is separate from the other two webs.

Addresses start at the site root (`/movies`). Old `/admin/...` links redirect there.
