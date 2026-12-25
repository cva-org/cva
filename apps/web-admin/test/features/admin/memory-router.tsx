import '@testing-library/jest-dom/vitest';
// Registers the error texts that data tables show; the app does this in its providers.
import '@repo/web-core/errors';
import { act } from '@testing-library/react';
import type { ReactElement } from 'react';
import { matchPath } from '@repo/web-core/match-path';
import { writeNavigationState } from '@repo/web-core/history-state';
import { openPath, usePathname } from '@repo/web-core/testing/next-navigation';

type TestEntry = string | { pathname: string; state?: unknown };
type TestRoute = { path: string; element: ReactElement };

const matchRoute = (routes: TestRoute[], pathname: string) =>
  routes.find(({ path }) => path === '*' || matchPath(path, pathname));

/** Test router that picks an element by path; `router.state.location` reads the address bar. */
export function createMemoryRouter(
  routes: TestRoute[],
  { initialEntries: [entry] }: { initialEntries: [TestEntry] },
) {
  const { pathname: path, state } =
    typeof entry === 'string' ? { pathname: entry, state: undefined } : entry;
  writeNavigationState(path, state);
  // `useParams` knows one pattern, so it follows the only route here that has params.
  openPath(path, routes.find((route) => route.path.includes(':'))?.path);
  return {
    routes,
    state: {
      get location() {
        return { pathname: window.location.pathname, search: window.location.search };
      },
    },
    navigate: (delta: number) =>
      act(async () => {
        const settled = new Promise((resolve) =>
          window.addEventListener('popstate', resolve, { once: true }),
        );
        window.history.go(delta);
        await settled;
      }),
  };
}

export function RouterProvider({ router }: { router: ReturnType<typeof createMemoryRouter> }) {
  return matchRoute(router.routes, usePathname())?.element ?? null;
}
