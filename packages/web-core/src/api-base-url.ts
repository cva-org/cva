let baseUrl = '/api/v1';

/** Set once by the runtime config provider, before any request is sent. */
export function setApiBaseUrl(url: string) {
  baseUrl = url.replace(/\/+$/, '');
}

/** On the server a relative URL has no host, so server code reads the environment instead. */
export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') return baseUrl;
  const configured = process.env.API_INTERNAL_URL || process.env.API_BASE_URL;
  if (configured && /^https?:\/\//.test(configured)) return configured.replace(/\/+$/, '');
  return `${process.env.API_ORIGIN || 'http://localhost:3000'}/api/v1`;
}
