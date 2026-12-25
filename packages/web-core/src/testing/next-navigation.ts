import { useMemo, useSyncExternalStore } from 'react';
import { matchPath } from '../match-path';

// Stand-in for next/navigation in tests: the address bar of jsdom is the router.
const listeners = new Set<() => void>();
let routePattern = '';

const notify = () => listeners.forEach((listener) => listener());

if (typeof window !== 'undefined') {
  for (const method of ['pushState', 'replaceState'] as const) {
    const original = window.history[method].bind(window.history);
    window.history[method] = (...args) => {
      original(...args);
      notify();
    };
  }
  window.addEventListener('popstate', notify);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setRoutePattern(pattern: string) {
  routePattern = pattern;
}

/** Opens `path`; `pattern` such as `/movies/:slug` tells `useParams` how to read it. */
export function openPath(path: string, pattern = '') {
  routePattern = pattern;
  window.history.replaceState(null, '', path);
}

export function resetNavigation() {
  if (typeof window === 'undefined') return;
  openPath('/');
  window.sessionStorage.clear();
}

const router = {
  push: (href: string) => window.history.pushState(null, '', href),
  replace: (href: string) => window.history.replaceState(null, '', href),
  back: () => window.history.back(),
  forward: () => window.history.forward(),
  refresh: () => {},
  prefetch: () => {},
};

export const useRouter = () => router;

export const usePathname = () => useSyncExternalStore(subscribe, () => window.location.pathname);

export function useSearchParams() {
  const search = useSyncExternalStore(subscribe, () => window.location.search);
  return useMemo(() => new URLSearchParams(search), [search]);
}

export function useParams() {
  const pathname = usePathname();
  return useMemo(() => matchPath(routePattern, pathname)?.params ?? {}, [pathname]);
}

export function redirect(href: string): never {
  throw new Error(`NEXT_REDIRECT ${href}`);
}

export function notFound(): never {
  throw new Error('NEXT_NOT_FOUND');
}
