import { QueryClient } from '@tanstack/react-query';
import { type AnchorHTMLAttributes, type ReactElement, useSyncExternalStore } from 'react';

/** No retries, so a failing query shows its error at once. */
export const createTestQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

type Route = { path: string; element: ReactElement };
type Location = { pathname: string; search: string };

const ORIGIN = 'http://localhost';
const listeners = new Set<() => void>();
let routes: Route[] = [];
let location: Location = { pathname: '/', search: '' };

function sync(href: string) {
  const { pathname, search } = new URL(href, `${ORIGIN}${location.pathname}`);
  location = { pathname, search };
  for (const notify of listeners) notify();
}

// Next.js follows direct history calls too, so the stand-in listens to them.
for (const method of ['pushState', 'replaceState'] as const) {
  const original = window.history[method].bind(window.history);
  window.history[method] = (data, unused, url) => {
    original(data, unused, url);
    if (url != null) sync(String(url));
  };
}

const go = (href: string) => window.history.pushState(null, '', href);

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};

const useLocation = () =>
  useSyncExternalStore(
    subscribe,
    () => location,
    () => location,
  );

function match(path: string, pathname: string): Record<string, string> | null {
  if (path === '*') return {};
  const pattern = path.split('/');
  const parts = pathname.split('/');
  if (pattern.length !== parts.length) return null;
  const params: Record<string, string> = {};
  for (const [i, segment] of pattern.entries()) {
    if (segment.startsWith(':')) params[segment.slice(1)] = decodeURIComponent(parts[i] ?? '');
    else if (segment !== parts[i]) return null;
  }
  return params;
}

function current(pathname: string) {
  for (const route of routes) {
    const params = match(route.path, pathname);
    if (params) return { route, params };
  }
  return null;
}

export function createMemoryRouter(
  next: Route[],
  { initialEntries }: { initialEntries: string[] },
) {
  routes = next;
  go(initialEntries.at(-1) ?? '/');
  return {
    get state() {
      return { location };
    },
    navigate: async (href: string, _options?: { replace?: boolean }) => go(href),
  };
}
export type MemoryRouter = ReturnType<typeof createMemoryRouter>;

export function RouterProvider(_props: { router: MemoryRouter }) {
  const { pathname } = useLocation();
  return current(pathname)?.route.element ?? null;
}

const router = {
  push: (href: string) => go(href),
  replace: (href: string) => go(href),
  back: () => undefined,
  forward: () => undefined,
  refresh: () => undefined,
  prefetch: () => undefined,
};

/** Stands in for `next/navigation`. */
export const nextNavigation = {
  useRouter: () => router,
  usePathname: () => useLocation().pathname,
  useSearchParams: () => new URLSearchParams(useLocation().search),
  useParams: () => current(useLocation().pathname)?.params ?? {},
  redirect: (href: string) => go(href),
};

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  href: string;
  replace?: boolean;
  scroll?: boolean;
  prefetch?: boolean | null;
  onNavigate?: (event: { preventDefault: () => void }) => void;
};

/** Stands in for `next/link`. */
export function NextLink({
  href,
  onClick,
  replace: _replace,
  scroll: _scroll,
  prefetch: _prefetch,
  onNavigate,
  ...props
}: LinkProps) {
  return (
    <a
      {...props}
      href={href}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        event.preventDefault();
        let held = false;
        onNavigate?.({ preventDefault: () => (held = true) });
        if (!held) go(href);
      }}
    />
  );
}
