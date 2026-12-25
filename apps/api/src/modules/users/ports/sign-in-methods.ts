import type { AuthProvider } from '../../auth/auth.model.js';

/** Sign-in methods of users, owned by the auth module. */
export abstract class SignInMethods {
  /** Providers per user id; users without any identity are missing from the map. */
  abstract providersOf(userIds: string[]): Promise<Map<string, AuthProvider[]>>;
}
