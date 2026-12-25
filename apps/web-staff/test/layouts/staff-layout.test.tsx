import { signOut, useSession, type SessionUser } from '@repo/web-core/session';
import { renderWithProviders } from '@repo/web-core/testing/render';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StaffLayout } from '@/layouts/staff-layout';
import {
  adminUser,
  cinemaAdmin,
  CINEMA_ID,
  page,
  staffUser,
  stubFetch,
} from '../features/staff/showtimes.mocks';

vi.mock('@repo/web-core/session', () => ({ useSession: vi.fn(), signOut: vi.fn() }));

function renderLayout(path = '/', user: SessionUser = staffUser) {
  vi.mocked(useSession).mockReturnValue({ user, status: 'authenticated' });
  return renderWithProviders(<StaffLayout>Content</StaffLayout>, { path });
}

beforeEach(() => {
  vi.mocked(signOut).mockResolvedValue(undefined);
  vi.stubGlobal('fetch', stubFetch({ '/api/v1/admin/cinemas': () => page([cinemaAdmin]) }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('StaffLayout', () => {
  it('shows only the pages that exist', async () => {
    renderLayout();
    const nav = await screen.findByRole('navigation', { name: 'Staff' });
    const names = Array.from(nav.querySelectorAll('a'), (link) => link.textContent);
    expect(names).toEqual(['Overview', 'Showtimes']);
  });

  it('names the current page and the cinema of a cinema-scoped employee', async () => {
    renderLayout('/showtimes');
    expect(await screen.findByText('Rap Demo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Showtimes' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current');
  });

  it('shows a cinema name to an admin only after one is chosen', async () => {
    const { unmount } = renderLayout('/showtimes', adminUser);
    await screen.findByRole('button', { name: /Admin/ });
    expect(screen.queryByText('Rap Demo')).not.toBeInTheDocument();
    unmount();

    renderLayout(`/showtimes?cinemaId=${CINEMA_ID}`, adminUser);
    expect(await screen.findByText('Rap Demo')).toBeInTheDocument();
  });
});
