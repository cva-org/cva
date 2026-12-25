import type { Role } from '@repo/contracts';
import { apiFetch } from './api-client';

// The session endpoints exist on every web, so they are written here once instead of
// depending on the generated client of one app. The shapes match the generated models.

type Envelope<T> = { success: true; data: T; message: string; timestamp: string };

export type Me = {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  dateOfBirth: string | null;
  role: Role;
  cinemaId: string | null;
  emailVerified: boolean;
  createdAt: string;
};

export type AccessTokenResponse = Envelope<{
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}>;

export const refreshToken = () =>
  apiFetch<AccessTokenResponse>('/auth/refresh', { method: 'POST' });

export const logout = () => apiFetch<void>('/auth/logout', { method: 'POST' });

export const logoutAll = () => apiFetch<void>('/auth/logout-all', { method: 'POST' });

export const getMe = () => apiFetch<Envelope<Me>>('/me', { method: 'GET' });
