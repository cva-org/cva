import { InternalLoginPage } from '@repo/web-core/internal-auth/internal-login-page';
import { signOut } from '@repo/web-core/session';
import { renderWithProviders } from '@repo/web-core/testing/render';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { STAFF_ROLES } from '@/features/staff/staff-modules';
import { calls, err, jsonResponse, staffUser, stubFetch } from '../staff/showtimes.mocks';

const token = () => jsonResponse({ success: true, data: { accessToken: 't', expiresIn: 900 } });
const me = (role: string) => () => jsonResponse({ success: true, data: { ...staffUser, role } });
const loggedOut = () => new Response(null, { status: 204 });

function submit(path = '/login') {
  renderWithProviders(
    <InternalLoginPage appTitle="Staff" allowedRoles={STAFF_ROLES} homePath="/" />,
    { path },
  );
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@cinema.local' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'not-a-real-one' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

afterEach(async () => {
  await signOut().catch(() => {});
  calls.length = 0;
  vi.unstubAllGlobals();
});

describe('InternalLoginPage', () => {
  it('sends an employee to the returnTo page', async () => {
    vi.stubGlobal(
      'fetch',
      stubFetch({
        'POST /api/v1/auth/login': token,
        '/api/v1/me': me('staff'),
        'POST /api/v1/auth/logout': loggedOut,
      }),
    );
    submit('/login?returnTo=%2Fshowtimes');
    await waitFor(() => expect(window.location.pathname).toBe('/showtimes'));
  });

  it('signs a customer out again with a message', async () => {
    vi.stubGlobal(
      'fetch',
      stubFetch({
        'POST /api/v1/auth/login': token,
        '/api/v1/me': me('customer'),
        'POST /api/v1/auth/logout': loggedOut,
      }),
    );
    submit();
    expect(await screen.findByText(/This account cannot use this site/)).toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/auth/logout'))).toBe(true);
    expect(window.location.pathname).toBe('/login');
  });

  it('shows the API error for wrong credentials', async () => {
    vi.stubGlobal(
      'fetch',
      stubFetch({
        'POST /api/v1/auth/login': () =>
          err(401, 'AUTH.INVALID_CREDENTIALS', 'Email or password is incorrect'),
        'POST /api/v1/auth/logout': loggedOut,
      }),
    );
    submit();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('offers no Google sign-in and no registration', () => {
    vi.stubGlobal('fetch', stubFetch({ 'POST /api/v1/auth/logout': loggedOut }));
    renderWithProviders(
      <InternalLoginPage appTitle="Staff" allowedRoles={STAFF_ROLES} homePath="/" />,
      { path: '/login' },
    );
    expect(screen.queryByText(/google|sign up|register/i)).not.toBeInTheDocument();
  });
});
