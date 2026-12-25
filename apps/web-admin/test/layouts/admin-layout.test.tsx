import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signOut, useSession } from '@repo/web-core/session';
import { renderWithProviders } from '@repo/web-core/testing/render';
import { AdminOverview } from '@/features/admin/admin-overview';
import { AdminShell } from '@/layouts/admin-shell';
import { createMemoryRouter, RouterProvider } from '../features/admin/memory-router';

vi.mock('@repo/web-core/session', () => ({ useSession: vi.fn(), signOut: vi.fn() }));

type Session = ReturnType<typeof useSession>;
type SessionUser = NonNullable<Session['user']>;

function setUser(role: SessionUser['role'] | null) {
  vi.mocked(useSession).mockReturnValue(
    role
      ? {
          status: 'authenticated',
          user: {
            id: '4b3c1f8e-6c0a-4e43-9a39-0a4d1f5f7a10',
            email: `${role}@cinema.test`,
            fullName: 'Linh Nguyen',
            role,
          } as SessionUser,
        }
      : { status: 'unauthenticated', user: null },
  );
}

function renderShell(path = '/') {
  const shell = (
    <AdminShell>
      <AdminOverview />
    </AdminShell>
  );
  const router = createMemoryRouter(
    [
      { path: '/login', element: <h1>Sign in</h1> },
      { path: '/403', element: <h1>Access Denied</h1> },
      { path: '*', element: shell },
    ],
    { initialEntries: [path] },
  );
  renderWithProviders(<RouterProvider router={router} />, { path });
}

const sidebarLinks = () =>
  within(screen.getByRole('navigation', { name: 'Admin' }))
    .getAllByRole('link')
    .map((link) => link.getAttribute('href'));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(signOut).mockResolvedValue();
});

describe('AdminShell', () => {
  it('shows an administrator every module at the site root', () => {
    setUser('admin');
    renderShell();
    expect(sidebarLinks()).toEqual([
      '/',
      '/seat-types',
      '/audit-logs',
      '/users',
      '/movies',
      '/cinemas',
      '/concessions',
      '/showtimes',
      '/pricing',
    ]);
  });

  it('hides users, audit logs and pricing from staff', () => {
    setUser('staff');
    renderShell();
    expect(sidebarLinks()).toEqual([
      '/',
      '/seat-types',
      '/movies',
      '/cinemas',
      '/concessions',
      '/showtimes',
    ]);
  });

  it('marks the current module and names it in the topbar', () => {
    setUser('admin');
    renderShell('/movies/42');
    expect(screen.getByRole('link', { current: 'page' })).toHaveAttribute('href', '/movies');
    expect(within(screen.getByRole('banner')).getByText('Movie details')).toBeInTheDocument();
  });

  it('sends a visitor to sign in and remembers the page', async () => {
    setUser(null);
    renderShell('/users?page=2');
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(new URLSearchParams(window.location.search).get('returnTo')).toBe('/users?page=2');
  });

  it('refuses a customer', async () => {
    setUser('customer');
    renderShell();
    await waitFor(() => expect(window.location.pathname).toBe('/403'));
  });

  it('signs out from the user menu', async () => {
    setUser('manager');
    renderShell();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Linh Nguyen' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Sign out' }));
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(signOut).toHaveBeenCalledOnce();
  });
});
