'use client';

import NextLink from 'next/link';
import {
  useParams as useNextParams,
  usePathname,
  useRouter,
  useSearchParams as useNextSearchParams,
} from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from 'react';
import {
  readNavigationState,
  subscribeNavigationState,
  writeNavigationState,
} from './history-state';
import { guardNavigation } from './leave-guard-registry';
import { matchPath, type PathMatch } from './match-path';

export type To = string | { pathname?: string; search?: string; hash?: string };

export type NavigateOptions = { replace?: boolean; state?: unknown };

export type NavigateFunction = {
  (to: To, options?: NavigateOptions): void;
  (delta: number): void;
};

export type Location = { pathname: string; search: string; hash: string; state: unknown };

const withPrefix = (value: string | undefined, prefix: string) =>
  !value || value === prefix ? '' : value.startsWith(prefix) ? value : prefix + value;

function toHref(to: To): string {
  if (typeof to === 'string') return to;
  return `${to.pathname ?? ''}${withPrefix(to.search, '?')}${withPrefix(to.hash, '#')}`;
}

/** Full path of a target such as `?page=2`, used as the key of its state. */
function resolveHref(href: string): string {
  const url = new URL(href, window.location.href);
  return url.origin === window.location.origin ? url.pathname + url.search + url.hash : url.href;
}

export function useNavigate(): NavigateFunction {
  const router = useRouter();
  return useCallback(
    (to: To | number, { replace = false, state }: NavigateOptions = {}) => {
      if (typeof to === 'number') {
        guardNavigation(() => window.history.go(to));
        return;
      }
      const href = resolveHref(toHref(to));
      guardNavigation(() => {
        writeNavigationState(href, state);
        if (replace) router.replace(href);
        else router.push(href);
      });
    },
    [router],
  );
}

function subscribeHash(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

export function useLocation(): Location {
  const pathname = usePathname();
  const query = useNextSearchParams().toString();
  const search = query ? `?${query}` : '';
  const hash = useSyncExternalStore(
    subscribeHash,
    () => window.location.hash,
    () => '',
  );
  const rawState = useSyncExternalStore(
    subscribeNavigationState,
    // The address bar keeps the exact spelling the state was saved under.
    () => readNavigationState(window.location.pathname + window.location.search),
    () => null,
  );
  return useMemo(
    () => ({
      pathname,
      search,
      hash,
      state: rawState === null ? null : (JSON.parse(rawState) as unknown),
    }),
    [pathname, search, hash, rawState],
  );
}

export type URLSearchParamsInit =
  string | [string, string][] | Record<string, string | string[]> | URLSearchParams;

export function createSearchParams(init: URLSearchParamsInit = ''): URLSearchParams {
  if (typeof init === 'string' || Array.isArray(init) || init instanceof URLSearchParams) {
    return new URLSearchParams(init);
  }
  return new URLSearchParams(
    Object.entries(init).flatMap(([key, value]) =>
      Array.isArray(value) ? value.map((item) => [key, item]) : [[key, value]],
    ),
  );
}

export type SetURLSearchParams = (
  next: URLSearchParamsInit | ((previous: URLSearchParams) => URLSearchParamsInit),
  options?: NavigateOptions,
) => void;

/** Changes only the query, without a server round trip and without scrolling to the top. */
export function useSearchParams(): [URLSearchParams, SetURLSearchParams] {
  const query = useNextSearchParams().toString();
  const searchParams = useMemo(() => new URLSearchParams(query), [query]);

  const setSearchParams = useCallback<SetURLSearchParams>(
    (next, { replace = false, state } = {}) => {
      const init = typeof next === 'function' ? next(new URLSearchParams(query)) : next;
      const search = createSearchParams(init).toString();
      const href = window.location.pathname + (search ? `?${search}` : '');
      guardNavigation(() => {
        writeNavigationState(href, state);
        if (replace) window.history.replaceState(null, '', href);
        else window.history.pushState(null, '', href);
      });
    },
    [query],
  );

  return [searchParams, setSearchParams];
}

type ParamsOf<T> = T extends string
  ? { readonly [key in T]: string | undefined }
  : { readonly [key in keyof T]: T[key] | undefined };

export function useParams<
  T extends string | Record<string, string | undefined> = string,
>(): ParamsOf<T> {
  const params = useNextParams<Record<string, string | string[]>>();
  return useMemo(() => {
    const decoded = Object.entries(params ?? {}).map(([key, value]) => {
      const text = Array.isArray(value) ? value.join('/') : value;
      try {
        return [key, decodeURIComponent(text)];
      } catch {
        return [key, text];
      }
    });
    return Object.fromEntries(decoded) as ParamsOf<T>;
  }, [params]);
}

export function useMatch(pattern: string | { path: string; end?: boolean }): PathMatch | null {
  return matchPath(pattern, usePathname());
}

export type LinkProps = Omit<ComponentProps<typeof NextLink>, 'href' | 'onNavigate' | 'as'> & {
  to: To;
  state?: unknown;
};

export function Link({ to, state, replace, ...props }: LinkProps) {
  const router = useRouter();
  const href = toHref(to);
  return (
    <NextLink
      href={href}
      replace={replace}
      onNavigate={(event) => {
        const target = resolveHref(href);
        let held = false;
        const allowed = guardNavigation(() => {
          writeNavigationState(target, state);
          // A held link has already been cancelled, so it is followed here once confirmed.
          if (held) router[replace ? 'replace' : 'push'](target);
        });
        if (!allowed) {
          held = true;
          event.preventDefault();
        }
      }}
      {...props}
    />
  );
}

type NavLinkState = { isActive: boolean; isPending: boolean };

export type NavLinkProps = Omit<LinkProps, 'className' | 'children'> & {
  /** Active only on the exact path, not on the pages below it. */
  end?: boolean;
  className?: string | ((state: NavLinkState) => string | undefined);
  children?: ReactNode | ((state: NavLinkState) => ReactNode);
};

export function NavLink({ to, end = false, className, children, ...props }: NavLinkProps) {
  const pathname = usePathname();
  const target = toHref(to).split(/[?#]/)[0];
  const isActive = matchPath({ path: target, end: end || target === '/' }, pathname) !== null;
  const state = { isActive, isPending: false };
  return (
    <Link
      to={to}
      aria-current={isActive ? 'page' : undefined}
      className={typeof className === 'function' ? className(state) : className}
      {...props}
    >
      {typeof children === 'function' ? children(state) : children}
    </Link>
  );
}

export function Navigate({ to, replace, state }: { to: To; replace?: boolean; state?: unknown }) {
  const navigate = useNavigate();
  const href = toHref(to);
  useEffect(() => {
    navigate(href, { replace, state });
    // `state` is often an inline object; only a new target should navigate again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, href, replace]);
  return null;
}
