type Guard = {
  shouldBlock: () => boolean;
  onBlocked: (proceed: () => void) => void;
};

const guards = new Set<Guard>();

export function registerGuard(guard: Guard): () => void {
  guards.add(guard);
  return () => {
    guards.delete(guard);
  };
}

/** Runs `action`, or hands it to the guard that wants the user to confirm first. */
export function guardNavigation(action: () => void): boolean {
  for (const guard of guards) {
    if (guard.shouldBlock()) {
      guard.onBlocked(action);
      return false;
    }
  }
  action();
  return true;
}
