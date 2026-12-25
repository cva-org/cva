import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { matchPath } from '@repo/web-core/match-path';
import { openPath, setRoutePattern } from '@repo/web-core/testing/next-navigation';

/** Small router for tests that move between pages; the App Router is not running there. */
export type RouteObject = { path: string; element: ReactNode };

export const testRouter = {
  state: {
    get location() {
      return { pathname: window.location.pathname, search: window.location.search };
    },
  },
  /** Browser history moves asynchronously, so a step back waits for it. */
  navigate: (to: string | number) => {
    if (typeof to === 'string') {
      window.history.pushState(null, '', to);
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      window.addEventListener('popstate', () => resolve(), { once: true });
      window.history.go(to);
    });
  },
};

function MatchedRoute({ routes }: { routes: RouteObject[] }) {
  const pathname = usePathname();
  const match =
    routes.find((route) => route.path !== '*' && matchPath(route.path, pathname)) ??
    routes.find((route) => route.path === '*');
  setRoutePattern(match && match.path !== '*' ? match.path : '');
  return <>{match?.element}</>;
}

export function Route(_props: { path: string; element: ReactNode }) {
  return null;
}

export function Routes({ children }: { children: ReactNode }) {
  const routes = Children.toArray(children)
    .filter((child): child is ReactElement<RouteObject> => isValidElement(child))
    .map((child) => child.props);
  return <MatchedRoute routes={routes} />;
}

export function createMemoryRouter(
  routes: RouteObject[],
  { initialEntries = ['/'] }: { initialEntries?: string[] } = {},
) {
  openPath(initialEntries[0]);
  for (const entry of initialEntries.slice(1)) window.history.pushState(null, '', entry);
  return { ...testRouter, routes };
}

export function RouterProvider({ router }: { router: { routes: RouteObject[] } }) {
  return <MatchedRoute routes={router.routes} />;
}
