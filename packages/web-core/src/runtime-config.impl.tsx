'use client';

import { createContext, use, type ReactNode } from 'react';
import { setApiBaseUrl } from './api-base-url';

export type RuntimeConfig = {
  /** Base URL the browser calls, for example `https://api.example.com/api/v1`. */
  apiBaseUrl: string;
  /** Empty hides the Google button. */
  googleClientId: string;
  /** Addresses of the three webs. A missing or empty value hides the menu links to that web. */
  userWebUrl?: string;
  adminWebUrl?: string;
  staffWebUrl?: string;
};

const RuntimeConfigContext = createContext<RuntimeConfig>({
  apiBaseUrl: '/api/v1',
  googleClientId: '',
});

export function RuntimeConfigProvider({
  config,
  children,
}: {
  config: RuntimeConfig;
  children: ReactNode;
}) {
  // Set while rendering: queries of child components may start before a parent effect runs.
  if (typeof window !== 'undefined') setApiBaseUrl(config.apiBaseUrl);
  return <RuntimeConfigContext value={config}>{children}</RuntimeConfigContext>;
}

export function useRuntimeConfig(): RuntimeConfig {
  return use(RuntimeConfigContext);
}
