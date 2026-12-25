'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { registerGuard } from './leave-guard-registry';

export type LeaveGuard =
  | { state: 'unblocked'; proceed: undefined; reset: undefined }
  | { state: 'blocked'; proceed: () => void; reset: () => void };

/**
 * Holds back links and `navigate()` calls while `when` is true, and warns before the tab closes.
 * Same result shape as react-router's `useBlocker`. The browser back button is not covered,
 * because Next.js has no hook for it.
 */
export function useLeaveGuard(when: boolean | (() => boolean)): LeaveGuard {
  const [pending, setPending] = useState<{ run: () => void } | null>(null);
  const latest = useRef(when);

  useLayoutEffect(() => {
    latest.current = when;
  });

  useEffect(() => {
    const shouldBlock = () =>
      typeof latest.current === 'function' ? latest.current() : latest.current;
    const unregister = registerGuard({ shouldBlock, onBlocked: (run) => setPending({ run }) });
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (shouldBlock()) event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      unregister();
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  const reset = useCallback(() => setPending(null), []);

  if (!pending) return { state: 'unblocked', proceed: undefined, reset: undefined };
  return {
    state: 'blocked',
    proceed: () => {
      setPending(null);
      pending.run();
    },
    reset,
  };
}
