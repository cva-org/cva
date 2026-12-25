import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider, type TestEntry } from './memory-router';

/** No retries, so a failing query shows its error at once. */
export function createTestQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

/** Renders `ui` at `path`; pass `pattern` (`/movies/:slug`) when the page reads route params. */
export function renderWithProviders(
  ui: ReactElement,
  {
    path = '/',
    pattern = '*',
    queryClient = createTestQueryClient(),
  }: { path?: TestEntry; pattern?: string; queryClient?: QueryClient } = {},
) {
  const router = createMemoryRouter([{ path: pattern, element: ui }], { initialEntries: [path] });
  return {
    queryClient,
    router,
    ...render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  };
}
