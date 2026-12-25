import type { Role } from '@repo/contracts';

/** The caller of a request, read from the access token. */
export type AuthContext = {
  userId: string;
  sessionId: string;
  role: Role;
  cinemaId?: string;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- Express types are extended this way
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}
