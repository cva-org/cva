// The App Router has no per-entry state, so it is kept in sessionStorage under the target URL.
const PREFIX = 'nav-state:';
const listeners = new Set<() => void>();

const keyOf = (url: string) => PREFIX + url.split('#')[0];

/** Saves the state of the page at `url`, or clears an older one when `state` is undefined. */
export function writeNavigationState(url: string, state: unknown) {
  try {
    if (state === undefined || state === null) sessionStorage.removeItem(keyOf(url));
    else sessionStorage.setItem(keyOf(url), JSON.stringify(state));
  } catch {
    // Storage can be full or blocked; the page then opens without its state.
  }
  listeners.forEach((listener) => listener());
}

export function readNavigationState(url: string): string | null {
  try {
    return sessionStorage.getItem(keyOf(url));
  } catch {
    return null;
  }
}

export function subscribeNavigationState(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
