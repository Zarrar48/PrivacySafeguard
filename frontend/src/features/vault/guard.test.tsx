import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '@/lib/apiClient';
import { makeVaultStatus } from '@/test/factories';
import { renderWithProviders } from '@/test/render';
import type { VaultStatus } from '@/types/api';

import { lockPromptSkipped, skipLockPrompt } from './model/prompt';
import { useVaultSession } from './model/session';
import { clearVaultSession, LockPrompt, VaultGuard } from './index';

const GRANT = {
  token: 't'.repeat(43),
  expires_at: new Date(Date.now() + 600_000).toISOString(),
};

function serve(status: Partial<VaultStatus>) {
  return vi.spyOn(api, 'get').mockImplementation((_, config) =>
    Promise.resolve({
      data: makeVaultStatus({
        ...status,
        unlocked: Boolean(config?.headers && 'Authorization' in config.headers),
      }),
    }),
  );
}

function Nav() {
  const navigate = useNavigate();
  return (
    <nav>
      {['/', '/protect', '/history', '/decrypt'].map((path) => (
        <button
          key={path}
          type="button"
          onClick={() => {
            void navigate(path);
          }}
        >
          Go {path}
        </button>
      ))}
    </nav>
  );
}

function guard(route: string) {
  return renderWithProviders(
    <>
      <VaultGuard />
      <Nav />
    </>,
    route,
  );
}

beforeEach(() => {
  clearVaultSession();
  sessionStorage.clear();
});

describe('lock prompt', () => {
  it('asks on first use and a skip lasts only for this visit', async () => {
    serve({ configured: false });
    const first = renderWithProviders(<LockPrompt pathname="/" />);
    const dialog = await screen.findByRole('dialog', { name: 'Lock your key history' });
    expect(dialog).toHaveTextContent('asks again the next time you open it');
    await userEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(lockPromptSkipped()).toBe(true);
    first.unmount();

    renderWithProviders(<LockPrompt pathname="/" />).unmount();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    sessionStorage.clear();
    renderWithProviders(<LockPrompt pathname="/protect" />);
    expect(await screen.findByRole('dialog', { name: 'Lock your key history' })).toBeVisible();
  });

  it('closing the dialog counts as a skip', async () => {
    serve({ configured: false });
    renderWithProviders(<LockPrompt pathname="/" />);
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(lockPromptSkipped()).toBe(true);
  });

  it('stays away once a lock exists and on the history page', async () => {
    const get = serve({ configured: true, password: true });
    renderWithProviders(<LockPrompt pathname="/" />);
    await waitFor(() => {
      expect(get).toHaveBeenCalled();
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    get.mockImplementation(() => Promise.resolve({ data: makeVaultStatus() }));
    renderWithProviders(<LockPrompt pathname="/history" />);
    await waitFor(() => {
      expect(get).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('sets a password, then locks the history straight away', async () => {
    serve({ configured: false });
    const post = vi
      .spyOn(api, 'post')
      .mockImplementation((url) =>
        Promise.resolve({ data: url === '/api/v1/vault/password' ? GRANT : null }),
      );
    renderWithProviders(<LockPrompt pathname="/" />);
    await screen.findByRole('dialog');
    await userEvent.click(screen.getByRole('button', { name: 'Use a password' }));
    await userEvent.type(screen.getByLabelText('New password'), 'long enough secret');
    await userEvent.type(screen.getByLabelText('Repeat password'), 'long enough secret');
    await userEvent.click(screen.getByRole('button', { name: 'Save password' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(post).toHaveBeenCalledWith('/api/v1/vault/lock', null, {
      headers: { Authorization: `Bearer ${GRANT.token}` },
    });
    expect(useVaultSession.getState().token).toBeNull();
    expect(lockPromptSkipped()).toBe(false);
  });

  it('does not ask after a lock was set up on the history page', async () => {
    const get = serve({ configured: false });
    renderWithProviders(
      <>
        <VaultGuard />
        <Nav />
      </>,
      '/history',
    );
    await waitFor(() => {
      expect(get).toHaveBeenCalled();
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    get.mockImplementation((_, config) =>
      Promise.resolve({
        data: makeVaultStatus({
          configured: true,
          password: true,
          unlocked: Boolean(config?.headers && 'Authorization' in config.headers),
        }),
      }),
    );
    useVaultSession.getState().grant(GRANT);
    await waitFor(() => {
      expect(get).toHaveBeenCalledTimes(2);
    });
    vi.spyOn(api, 'post').mockResolvedValue({ data: null });
    const seen: boolean[] = [];
    const observer = new MutationObserver(() => {
      seen.push(screen.queryByRole('dialog') !== null);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    await userEvent.click(screen.getByRole('button', { name: 'Go /' }));
    await waitFor(() => {
      expect(get.mock.calls.length).toBeGreaterThanOrEqual(3);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    observer.disconnect();
    expect(seen).not.toContain(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('remembers a skip even when storage is unavailable', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    } as unknown as Storage;
    expect(lockPromptSkipped(broken)).toBe(false);
    expect(skipLockPrompt(broken)).toBe(false);
  });
});

describe('lock on leave', () => {
  it('locks the history when the history page is left', async () => {
    serve({ configured: true, password: true });
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: null });
    guard('/history');
    useVaultSession.getState().grant(GRANT);
    await userEvent.click(screen.getByRole('button', { name: 'Go /protect' }));
    expect(useVaultSession.getState().token).toBeNull();
    expect(post).toHaveBeenCalledWith('/api/v1/vault/lock', null, {
      headers: { Authorization: `Bearer ${GRANT.token}` },
    });
  });

  it('locks when the decrypt page is left and not between other pages', async () => {
    serve({ configured: true, password: true });
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: null });
    guard('/');
    useVaultSession.getState().grant(GRANT);
    await userEvent.click(screen.getByRole('button', { name: 'Go /protect' }));
    await userEvent.click(screen.getByRole('button', { name: 'Go /decrypt' }));
    expect(useVaultSession.getState().token).toBe(GRANT.token);
    expect(post).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Go /history' }));
    expect(useVaultSession.getState().token).toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
  });
});
