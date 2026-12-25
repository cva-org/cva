import { useMutation, useQuery } from '@tanstack/react-query';
import { apiFetch } from '../api-client';

export type ChangePasswordPayload = { currentPassword: string; newPassword: string };
type PasswordOptionsResponse = { data: { action: 'change' | 'set_via_email' } };

export const passwordOptionsQueryKey = ['/auth/password/options'] as const;

export function usePasswordOptions(enabled: boolean) {
  return useQuery({
    queryKey: passwordOptionsQueryKey,
    queryFn: ({ signal }) =>
      apiFetch<PasswordOptionsResponse>('/auth/password/options', { signal }),
    enabled,
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (payload: ChangePasswordPayload) =>
      apiFetch<void>('/auth/password/change', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
  });
}
