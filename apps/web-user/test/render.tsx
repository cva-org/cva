import type { ReactElement } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import { renderWithProviders as renderPage } from '@repo/web-core/testing/render';
import { testRouter } from './router';

export { createTestQueryClient } from '@repo/web-core/testing/render';

/** Renders `ui` at `path`; read the address through `router.state.location`. */
export function renderWithProviders(
  ui: ReactElement,
  options: { path?: string; queryClient?: QueryClient } = {},
) {
  return { ...renderPage(ui, options), router: testRouter };
}
