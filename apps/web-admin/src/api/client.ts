import { apiFetch as coreFetch, type ApiRequestInit } from '@repo/web-core/api-client';

export * from '@repo/web-core/api-client';

/** Declared here because orval reads the signature of its mutator from this file. */
export function apiFetch<T>(url: string, options?: ApiRequestInit): Promise<T> {
  return coreFetch<T>(url, options);
}
