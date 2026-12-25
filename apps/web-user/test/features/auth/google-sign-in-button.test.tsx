import { render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
  delete window.google;
  document.head.querySelectorAll('script[src*="accounts.google.com/gsi/client"]').forEach((el) => {
    el.remove();
  });
});

describe('GoogleSignInButton', () => {
  it('loads the GIS script with hl=en and passes locale en to renderButton', async () => {
    vi.resetModules();

    const initialize = vi.fn();
    const renderButton = vi.fn();
    window.google = {
      accounts: {
        id: {
          initialize,
          renderButton,
        },
      },
    };

    const { GoogleSignInButton } = await import('@/features/auth/google-sign-in-button');
    const { RuntimeConfigProvider } = await import('@repo/web-core/runtime-config');
    const onCredential = vi.fn();
    render(
      <RuntimeConfigProvider config={{ apiBaseUrl: '/api/v1', googleClientId: 'test-client-id' }}>
        <GoogleSignInButton text="signup_with" onCredential={onCredential} />
      </RuntimeConfigProvider>,
    );

    const script = document.head.querySelector<HTMLScriptElement>(
      'script[src*="accounts.google.com/gsi/client"]',
    );
    expect(script).not.toBeNull();
    expect(script?.src).toBe('https://accounts.google.com/gsi/client?hl=en');

    script?.onload?.(new Event('load'));

    await waitFor(() => {
      expect(initialize).toHaveBeenCalledWith(
        expect.objectContaining({ client_id: 'test-client-id' }),
      );
      expect(renderButton).toHaveBeenCalledWith(
        expect.any(HTMLElement),
        expect.objectContaining({
          text: 'signup_with',
          locale: 'en',
        }),
      );
    });
  });
});
