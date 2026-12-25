import { ApiError } from '@repo/web-core/api-client';
import { getErrorMessage } from '@repo/web-core/errors';
import { InternalForgotPasswordPage } from '@repo/web-core/internal-auth/internal-forgot-password-page';
import { renderWithProviders } from '@repo/web-core/testing/render';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { calls, err, stubFetch, type FetchMap } from '../staff/showtimes.mocks';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const EMAIL = 'staff@cinema.local';
const NEW_PASSWORD = 'example-value-1';
const accepted = () => new Response(null, { status: 204 });

async function openResetStep(reset: FetchMap[string]) {
  vi.stubGlobal(
    'fetch',
    stubFetch({
      'POST /api/v1/auth/password/forgot': accepted,
      'POST /api/v1/auth/password/reset': reset,
    }),
  );
  renderWithProviders(<InternalForgotPasswordPage appTitle="Staff" />, {
    path: '/forgot-password',
  });
  fireEvent.change(screen.getByLabelText(/Email/), { target: { value: EMAIL } });
  fireEvent.click(screen.getByRole('button'));
  await screen.findByRole('heading', { name: 'Reset password' });
}

function fillReset(confirm = NEW_PASSWORD) {
  const digits = screen
    .getAllByRole('textbox')
    .filter((input) => (input as HTMLInputElement).type !== 'password');
  digits.forEach((input, i) => fireEvent.change(input, { target: { value: String(i + 1) } }));
  fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: NEW_PASSWORD } });
  fireEvent.change(screen.getByLabelText(/^Confirm new password/), { target: { value: confirm } });
  fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));
}

afterEach(() => {
  calls.length = 0;
  vi.unstubAllGlobals();
});

describe('InternalForgotPasswordPage', () => {
  it('resets the password and goes back to sign-in', async () => {
    await openResetStep(accepted);
    fillReset();
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(calls.find((c) => c.url.endsWith('/auth/password/reset'))?.body).toEqual({
      email: EMAIL,
      code: '123456',
      newPassword: NEW_PASSWORD,
    });
  });

  it('does not send passwords that differ', async () => {
    await openResetStep(accepted);
    fillReset('something-else');
    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/auth/password/reset'))).toBe(false);
  });

  it('stays on the reset step when the code is wrong', async () => {
    await openResetStep(() => err(400, 'AUTH.OTP_INVALID', 'Invalid code'));
    fillReset();
    expect(
      await screen.findByText(getErrorMessage(new ApiError(400, 'AUTH.OTP_INVALID', ''))),
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe('/forgot-password');
  });
});
