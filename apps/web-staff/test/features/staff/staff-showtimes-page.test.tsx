import { useSession, type SessionUser } from '@repo/web-core/session';
import { renderWithProviders } from '@repo/web-core/testing/render';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StaffShowtimesPage } from '@/features/staff/staff-showtimes-page';
import {
  adminUser,
  calls,
  cinemaAdmin,
  CINEMA_ID,
  makeSchedule,
  page,
  staffUser,
  stubFetch,
  type FetchMap,
} from './showtimes.mocks';

vi.mock('@repo/web-core/session', () => ({ useSession: vi.fn(), signOut: vi.fn() }));

const OTHER_CINEMA_ID = '55555555-5555-4555-8555-555555555555';

const showtimesMap = (overrides: FetchMap = {}): FetchMap => ({
  '/api/v1/admin/cinemas': () => page([cinemaAdmin]),
  '/api/v1/admin/showtimes': () =>
    page([
      makeSchedule({ status: 'published' }),
      makeSchedule({
        id: '44444444-4444-4444-8444-444444444444',
        status: 'cancelled',
        movie: { id: 'm2', title: 'Silent Comet', slug: 'silent-comet', posterUrl: null },
      }),
      makeSchedule({
        id: '66666666-6666-4666-8666-666666666666',
        status: 'draft',
        movie: { id: 'm3', title: 'Unfinished Draft', slug: 'unfinished-draft', posterUrl: null },
      }),
    ]),
  ...overrides,
});

function renderPage(url = '/showtimes?date=2026-12-20', user: SessionUser = staffUser) {
  vi.mocked(useSession).mockReturnValue({ user, status: 'authenticated' });
  return renderWithProviders(<StaffShowtimesPage />, { path: url });
}

const listCall = () => calls.find((c) => c.url.includes('/admin/showtimes'));

afterEach(() => {
  calls.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('StaffShowtimesPage', () => {
  it('lists published and cancelled showtimes of the staff cinema, without drafts', async () => {
    vi.stubGlobal('fetch', stubFetch(showtimesMap()));
    renderPage();

    expect(await screen.findByText('Stellar Odyssey')).toBeInTheDocument();
    expect(screen.getByText('Silent Comet')).toBeInTheDocument();
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(screen.queryByText('Unfinished Draft')).not.toBeInTheDocument();
    expect(listCall()?.url).toContain(`cinemaId=${CINEMA_ID}`);
    expect(listCall()?.url).toContain('from=2026-12-20');
    expect(listCall()?.url).toContain('to=2026-12-20');
  });

  it('ignores a cinemaId param for cinema-scoped staff', async () => {
    vi.stubGlobal('fetch', stubFetch(showtimesMap()));
    renderPage(`/showtimes?date=2026-12-20&cinemaId=${OTHER_CINEMA_ID}`);

    await screen.findByText('Stellar Odyssey');
    expect(listCall()?.url).toContain(`cinemaId=${CINEMA_ID}`);
    expect(screen.queryByRole('combobox', { name: 'Working cinema' })).not.toBeInTheDocument();
  });

  it('asks an admin to choose a cinema and scopes the list when chosen', async () => {
    vi.stubGlobal('fetch', stubFetch(showtimesMap()));
    renderPage('/showtimes?date=2026-12-20', adminUser);
    expect(screen.getByText(/Select a working cinema/)).toBeInTheDocument();
    expect(listCall()).toBeUndefined();

    act(() =>
      window.history.pushState(null, '', `/showtimes?date=2026-12-20&cinemaId=${OTHER_CINEMA_ID}`),
    );
    await screen.findByText('Stellar Odyssey');
    expect(listCall()?.url).toContain(`cinemaId=${OTHER_CINEMA_ID}`);
  });

  it('shows a no-cinema state when the account has none assigned', async () => {
    vi.stubGlobal('fetch', stubFetch(showtimesMap()));
    renderPage('/showtimes', { ...staffUser, cinemaId: null });
    expect(await screen.findByText('No cinema assigned')).toBeInTheDocument();
    expect(listCall()).toBeUndefined();
  });

  it('keeps the page in the URL and resets it on date change', async () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      makeSchedule({
        id: `99999999-9999-4999-8999-${String(i + 1).padStart(12, '0')}`,
        status: 'published',
        startAt: `2026-12-20T${String(8 + i).padStart(2, '0')}:00:00.000Z`,
        movie: { id: `m-${i}`, title: `Movie ${i + 1}`, slug: `movie-${i}`, posterUrl: null },
      }),
    );
    vi.stubGlobal(
      'fetch',
      stubFetch(showtimesMap({ '/api/v1/admin/showtimes': () => page(many) })),
    );

    renderPage('/showtimes?date=2026-12-20&page=2');
    expect(await screen.findByText('Movie 11')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(await screen.findByText('Movie 1')).toBeInTheDocument();
    expect(window.location.search).not.toContain('page=');

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => expect(window.location.search).toContain('page=2'));

    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-21' } });
    await waitFor(() => expect(window.location.search).toBe('?date=2026-12-21'));
  });
});
