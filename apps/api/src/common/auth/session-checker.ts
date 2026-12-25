import type { AuthContext } from './auth-context.js';

/** Implemented by the auth module, which exports it from a global module. */
export abstract class SessionChecker {
  /** False when the session ended, or the user's role or cinema changed since the token. */
  abstract isCurrent(auth: AuthContext): Promise<boolean>;
}
