# Staff web

Next.js app for cinema employees. Runs on http://localhost:4002.

Staff, managers and admins may sign in. A customer account is signed out again with a message.

## Pages

| Address            | Content                                                      |
| ------------------ | ------------------------------------------------------------ |
| `/login`           | Email and password sign-in. No Google sign-in, no sign-up.   |
| `/forgot-password` | Request a code by email and set a new password.              |
| `/`                | Overview of the available pages.                             |
| `/showtimes`       | Read-only list of published and cancelled screenings by day. |

Staff and managers always see their own cinema. Admins choose one, and the choice stays in the
address as `?cinemaId=`.

Counter, check-in and attendance need bookings, so they are not here yet.

## Commands

Run from the repository root.

```bash
pnpm dev:staff
pnpm --filter @app/web-staff typecheck
pnpm --filter @app/web-staff test
pnpm --filter @app/web-staff api:generate
```

## Adding a page

1. Add an entry to `src/features/staff/staff-modules.ts`. The sidebar and the overview use it.
2. Create `src/app/(workspace)/<path>/page.tsx`. Keep it thin and put the content in `src/features`.

Sign-in and password pages are shared with the admin web and live in
`packages/web-core/src/internal-auth`.
