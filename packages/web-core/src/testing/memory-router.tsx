import { createContext, use, type ReactNode } from 'react';
import { readNavigationState, writeNavigationState } from '../history-state';
import { matchPath } from '../match-path';
import { openPath, setRoutePattern, usePathname } from './next-navigation';

// The part of react-router's memory router the page tests use, on top of the test navigation.

export type TestRoute = {
  path?: string;
  index?: boolean;
  element?: ReactNode;
  children?: TestRoute[];
};

export type TestEntry = string | { pathname: string; search?: string; state?: unknown };
type Branch = { path: string; elements: ReactNode[] };

const join = (parent: string, path = '') =>
  path.startsWith('/') ? path : `${parent}/${path}`.replace(/\/+/g, '/');

function flatten(routes: TestRoute[], parent = '', elements: ReactNode[] = []): Branch[] {
  return routes.flatMap((route) => {
    const path = join(parent, route.path);
    const chain = route.element === undefined ? elements : [...elements, route.element];
    return route.children ? flatten(route.children, path, chain) : [{ path, elements: chain }];
  });
}

/** Static segments win over params, and `*` comes last. */
const rank = ({ path }: Branch) =>
  path.endsWith('*') ? 1000 : (path.match(/:/g)?.length ?? 0) * 10;

export function createMemoryRouter(
  routes: TestRoute[],
  { initialEntries = ['/'] }: { initialEntries?: TestEntry[] } = {},
) {
  const entry = initialEntries.at(-1) ?? '/';
  const url = typeof entry === 'string' ? entry : entry.pathname + (entry.search ?? '');
  writeNavigationState(url, typeof entry === 'string' ? undefined : entry.state);
  openPath(url);
  return {
    branches: flatten(routes).sort((a, b) => rank(a) - rank(b)),
    state: {
      get location() {
        const { pathname, search, hash } = window.location;
        const raw = readNavigationState(pathname + search);
        return {
          pathname,
          search,
          hash,
          state: raw === null ? null : (JSON.parse(raw) as unknown),
        };
      },
    },
    navigate(to: string | number, options: { replace?: boolean; state?: unknown } = {}) {
      if (typeof to === 'number') {
        window.history.go(to);
        return;
      }
      writeNavigationState(to, options.state);
      window.history[options.replace ? 'replaceState' : 'pushState'](null, '', to);
    },
  };
}

const OutletContext = createContext<ReactNode>(null);

export const Outlet = () => use(OutletContext);

export function RouterProvider({ router }: { router: ReturnType<typeof createMemoryRouter> }) {
  const pathname = usePathname();
  const branch = router.branches.find(({ path }) =>
    path.endsWith('*')
      ? matchPath({ path: path.slice(0, -1), end: false }, pathname)
      : matchPath(path, pathname),
  );
  setRoutePattern(branch && !branch.path.endsWith('*') ? branch.path : '');
  return branch?.elements.reduceRight<ReactNode>(
    (child, element) => <OutletContext value={child}>{element}</OutletContext>,
    null,
  );
}
