import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, api } from '@/lib/apiClient';
import { makeVaultStatus } from '@/test/factories';
import { renderWithProviders } from '@/test/render';
import type { VaultStatus } from '@/types/api';

import { ceremonyError, detectPlatform, localhostUrl } from './model/device';
import { activeToken } from './model/session';
import { creationOptions, fromBase64Url, requestOptions, toBase64Url } from './model/webauthn';
import { clearVaultSession, UnlockGate } from './index';

const GRANT = {
  token: 't'.repeat(43),
  expires_at: new Date(Date.now() + 600_000).toISOString(),
};
const BYTES = new Uint8Array([1, 2, 3]).buffer;

class FakeCredential {
  static isUserVerifyingPlatformAuthenticatorAvailable = vi.fn(() => Promise.resolve(true));
  id = 'AQID';
  rawId = BYTES;
  type = 'public-key';
  authenticatorAttachment = 'platform';
  constructor(readonly response: object) {}
  getClientExtensionResults() {
    return {};
  }
}

const credentials = { create: vi.fn(), get: vi.fn() };

function withDevice(): void {
  vi.stubGlobal('PublicKeyCredential', FakeCredential);
  Object.defineProperty(navigator, 'credentials', { configurable: true, value: credentials });
}

function serve(status: Partial<VaultStatus>): void {
  vi.spyOn(api, 'get').mockImplementation((_, config) =>
    Promise.resolve({
      data: makeVaultStatus({
        ...status,
        unlocked: Boolean(config?.headers && 'Authorization' in config.headers),
      }),
    }),
  );
}

function routePost(routes: Record<string, unknown>) {
  return vi.spyOn(api, 'post').mockImplementation((url) => {
    const value = routes[url];
    return value instanceof Error ? Promise.reject(value) : Promise.resolve({ data: value });
  });
}

function gate() {
  return renderWithProviders(
    <UnlockGate>
      <p>Secret list</p>
    </UnlockGate>,
  );
}

beforeEach(() => {
  clearVaultSession();
  credentials.create.mockReset();
  credentials.get.mockReset();
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'credentials');
});

describe('device helpers', () => {
  it.each([
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140', 0, 'windows'],
    ['Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile', 5, 'android'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari/604.1', 5, 'ios'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) Safari/605.1.15', 5, 'ios'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) Safari/605.1.15', 0, 'mac'],
    ['Mozilla/5.0 (X11; CrOS x86_64 16000.0.0) Chrome/140', 0, 'chromeos'],
    ['Mozilla/5.0 (X11; Linux x86_64) Firefox/150.0', 0, 'linux'],
    ['SomethingElse/1.0', 0, 'other'],
  ] as const)('recognizes %s', (agent, touch, platform) => {
    expect(detectPlatform(agent, touch)).toBe(platform);
  });

  it('points IP addresses at localhost', () => {
    expect(localhostUrl({ hostname: '127.0.0.1', href: 'http://127.0.0.1:8080/history?x=1' })).toBe(
      'http://localhost:8080/history?x=1',
    );
    expect(localhostUrl({ hostname: 'localhost', href: 'http://localhost:5173/' })).toBeNull();
  });

  it('turns browser errors into plain messages and keeps API errors', () => {
    expect(ceremonyError(new DOMException('x', 'NotAllowedError')).message).toMatch(/cancelled/);
    expect(ceremonyError(new DOMException('x', 'InvalidStateError')).message).toMatch(
      /already set up/,
    );
    expect(ceremonyError('odd').message).toBe('The device check did not finish. Try again.');
    const original = new ApiError('unlock_failed', 'Verification failed. Try again.', 401, null);
    expect(ceremonyError(original)).toBe(original);
  });

  it('treats an expired session as locked', () => {
    const now = Date.parse('2026-11-01T09:00:00Z');
    expect(activeToken({ token: 'a', expiresAt: '2026-11-01T09:10:00Z' }, now)).toBe('a');
    expect(activeToken({ token: 'a', expiresAt: '2026-11-01T08:59:59Z' }, now)).toBeNull();
    expect(activeToken({ token: null, expiresAt: null }, now)).toBeNull();
  });
});

describe('WebAuthn conversion', () => {
  it('round trips base64url', () => {
    const data = new Uint8Array([0, 250, 251, 252, 253, 254, 255]).buffer;
    expect(toBase64Url(data)).toBe('APr7_P3-_w');
    expect(new Uint8Array(fromBase64Url('APr7_P3-_w'))).toEqual(new Uint8Array(data));
  });

  it('decodes the binary fields of the server options', () => {
    const created = creationOptions({
      challenge: 'AQID',
      rp: { id: 'localhost', name: 'PrivacyGuard' },
      user: { id: 'BAU', name: 'privacyguard', displayName: 'PrivacyGuard' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      excludeCredentials: [{ id: 'Bg', type: 'public-key', transports: ['internal'] }],
    });
    expect(new Uint8Array(created.challenge as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]));
    expect(new Uint8Array(created.user.id as ArrayBuffer)).toEqual(new Uint8Array([4, 5]));
    expect(created.excludeCredentials?.[0]?.transports).toEqual(['internal']);
    const requested = requestOptions({ challenge: 'AQID', userVerification: 'required' });
    expect(requested.allowCredentials).toBeUndefined();
    expect(requested.userVerification).toBe('required');
  });
});

describe('UnlockGate', () => {
  it('sets up a password when the browser has no device lock', async () => {
    serve({ configured: false });
    const post = routePost({ '/api/v1/vault/password': GRANT });
    gate();
    expect(await screen.findByRole('heading', { name: 'Unlock your key history' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Set up device lock' })).toBeDisabled();
    expect(await screen.findByText(/cannot use device locks/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use a password instead' }));
    await userEvent.type(screen.getByLabelText('New password'), 'short');
    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('New password'), ' but longer');
    await userEvent.type(screen.getByLabelText('Repeat password'), 'different');
    expect(screen.getByText('The passwords do not match.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save password' })).toBeDisabled();
    await userEvent.clear(screen.getByLabelText('Repeat password'));
    await userEvent.type(screen.getByLabelText('Repeat password'), 'short but longer');
    await userEvent.click(screen.getByRole('button', { name: 'Save password' }));
    expect(await screen.findByText('Secret list')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(
      '/api/v1/vault/password',
      { password: 'short but longer' },
      { headers: {} },
    );
    expect(screen.getByText(/Unlocked\. Locks again in/)).toBeInTheDocument();
  });

  it('registers this device with user verification', async () => {
    withDevice();
    serve({ configured: false });
    const post = routePost({
      '/api/v1/vault/passkeys/options': {
        challenge_id: 'c1',
        options: {
          challenge: 'AQID',
          rp: { id: 'localhost', name: 'PrivacyGuard' },
          user: { id: 'BAU', name: 'privacyguard', displayName: 'PrivacyGuard' },
          pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
          excludeCredentials: [],
        },
      },
      '/api/v1/vault/passkeys': GRANT,
    });
    credentials.create.mockResolvedValue(
      new FakeCredential({
        clientDataJSON: BYTES,
        attestationObject: BYTES,
        getTransports: () => ['internal'],
      }),
    );
    gate();
    const setUp = await screen.findByRole('button', { name: 'Set up device lock' });
    await waitFor(() => {
      expect(setUp).toBeEnabled();
    });
    await userEvent.click(setUp);
    expect(await screen.findByText('Secret list')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(
      '/api/v1/vault/passkeys/options',
      { platform_only: true },
      { headers: {} },
    );
    const [, body] = post.mock.calls.find(([url]) => url === '/api/v1/vault/passkeys') ?? [];
    expect(body).toMatchObject({
      challenge_id: 'c1',
      label: 'device lock',
      credential: {
        id: 'AQID',
        rawId: 'AQID',
        response: { attestationObject: 'AQID', transports: ['internal'] },
      },
    });
  });

  it('unlocks with the device lock and locks again on request', async () => {
    withDevice();
    serve({ configured: true, passkeys: 1 });
    const post = routePost({
      '/api/v1/vault/unlock/options': {
        challenge_id: 'c2',
        options: {
          challenge: 'AQID',
          rpId: 'localhost',
          userVerification: 'required',
          allowCredentials: [{ id: 'AQID', type: 'public-key' }],
        },
      },
      '/api/v1/vault/unlock': GRANT,
      '/api/v1/vault/lock': null,
    });
    credentials.get.mockResolvedValue(
      new FakeCredential({
        clientDataJSON: BYTES,
        authenticatorData: BYTES,
        signature: new Uint8Array([9]).buffer,
        userHandle: null,
      }),
    );
    gate();
    expect(screen.queryByRole('button', { name: 'Use password' })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Unlock with device lock' }));
    expect(await screen.findByText('Secret list')).toBeInTheDocument();
    const publicKey = (credentials.get.mock.calls[0]?.[0] as CredentialRequestOptions).publicKey;
    expect(publicKey?.userVerification).toBe('required');
    expect(post).toHaveBeenCalledWith('/api/v1/vault/unlock', {
      challenge_id: 'c2',
      credential: expect.objectContaining({
        response: expect.objectContaining({ signature: 'CQ', userHandle: null }),
      }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Lock now' }));
    expect(await screen.findByRole('button', { name: 'Unlock with device lock' })).toBeVisible();
    expect(screen.queryByText('Secret list')).not.toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/api/v1/vault/lock', null, {
      headers: { Authorization: `Bearer ${GRANT.token}` },
    });
  });

  it('says so when the device check is cancelled', async () => {
    withDevice();
    serve({ configured: true, passkeys: 1, password: true });
    routePost({
      '/api/v1/vault/unlock/options': { challenge_id: 'c3', options: { challenge: 'AQID' } },
    });
    credentials.get.mockRejectedValue(new DOMException('timeout', 'NotAllowedError'));
    gate();
    await userEvent.click(await screen.findByRole('button', { name: 'Unlock with device lock' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The device check was cancelled or timed out. Try again.',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Use password' }));
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Unlock with device lock' })).toBeVisible();
  });

  it('shows a wrong password without echoing it', async () => {
    serve({ configured: true, password: true });
    routePost({
      '/api/v1/vault/unlock/password': new ApiError(
        'unlock_failed',
        'Verification failed. Try again.',
        401,
        null,
      ),
    });
    gate();
    await userEvent.type(await screen.findByLabelText('Password'), 'guess one');
    await userEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Verification failed. Try again.');
    expect(alert).not.toHaveTextContent('guess one');
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
  });

  it('reports when the status cannot be read', async () => {
    vi.spyOn(api, 'get').mockRejectedValue(new ApiError('network_error', 'Offline.', 0, null));
    gate();
    expect(await screen.findByText('The key history could not be checked')).toBeInTheDocument();
  });

  it('changes the password from the unlocked bar', async () => {
    serve({ configured: true, password: true });
    const post = routePost({
      '/api/v1/vault/unlock/password': GRANT,
      '/api/v1/vault/password': GRANT,
    });
    gate();
    await userEvent.type(await screen.findByLabelText('Password'), 'correct horse');
    await userEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Change password' }));
    const dialog = screen.getByRole('dialog', { name: 'Change password' });
    expect(dialog).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('New password'), 'a new passphrase');
    await userEvent.type(screen.getByLabelText('Repeat password'), 'a new passphrase');
    await userEvent.click(screen.getByRole('button', { name: 'Save password' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(post).toHaveBeenCalledWith(
      '/api/v1/vault/password',
      { password: 'a new passphrase' },
      { headers: { Authorization: `Bearer ${GRANT.token}` } },
    );
  });
});
