import { fireEvent, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api-client';
import { getErrorMessage } from '../src/errors';
import { InternalChangePasswordPage } from '../src/internal-auth/internal-change-password-page';
import { renderWithProviders } from '../src/testing/render';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

async function openForm(change: () => Response, action = 'change') {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
    url.endsWith('/auth/password/options') ? json(200, { data: { action } }) : change(),
  );
  vi.stubGlobal('fetch', fetchMock);
  renderWithProviders(<InternalChangePasswordPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
  return fetchMock;
}

async function submit(next: string, confirm = next) {
  fireEvent.change(await screen.findByLabelText(/^Current password/), {
    target: { value: 'old-example-1' },
  });
  fireEvent.change(screen.getByLabelText(/^New password/), { target: { value: next } });
  fireEvent.change(screen.getByLabelText(/^Confirm new password/), { target: { value: confirm } });
  fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('InternalChangePasswordPage', () => {
  it('sends the passwords, confirms and clears the form', async () => {
    const fetchMock = await openForm(() => new Response(null, { status: 204 }));
    await submit('new-example-1');
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Password changed'));
    const call = fetchMock.mock.calls.find(([url]) => url.endsWith('/auth/password/change'));
    expect(JSON.parse(String(call?.[1]?.body))).toEqual({
      currentPassword: 'old-example-1',
      newPassword: 'new-example-1',
    });
    expect(screen.getByLabelText(/^Current password/)).toHaveValue('');
  });

  it('does not send passwords that differ', async () => {
    const fetchMock = await openForm(() => new Response(null, { status: 204 }));
    await submit('new-example-1', 'new-example-2');
    expect(await screen.findByText('Passwords do not match')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('shows a wrong current password on its field', async () => {
    const code = 'AUTH.CURRENT_PASSWORD_INVALID';
    await openForm(() => json(400, { success: false, code, message: 'x' }));
    await submit('new-example-1');
    const message = getErrorMessage(new ApiError(400, code, 'x'));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('points accounts without a password to Forgot password', async () => {
    await openForm(() => new Response(null, { status: 204 }), 'set_via_email');
    expect(await screen.findByRole('link', { name: 'Forgot password' })).toHaveAttribute(
      'href',
      '/forgot-password',
    );
  });
});
