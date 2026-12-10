import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '@/test/render';

import {
  InstallButton,
  installGuide,
  listenForInstall,
  runningAsApp,
  useInstallState,
  type InstallChoice,
} from './index';

function promptEvent(outcome: InstallChoice['outcome']) {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  const prompt = vi.fn(() => Promise.resolve());
  Object.assign(event, { prompt, userChoice: Promise.resolve({ outcome, platform: 'web' }) });
  return { event, prompt };
}

let stop: () => void = () => undefined;

beforeEach(() => {
  useInstallState.setState({ promptEvent: null, installed: false });
  stop = listenForInstall();
});

afterEach(() => {
  stop();
});

describe('installGuide', () => {
  it.each([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari/604.1', 5, 'iPhone or iPad'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) Safari/605.1.15', 5, 'iPhone or iPad'],
    ['Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile', 5, 'Android'],
    [
      'Mozilla/5.0 (Linux; Android 15; SM-S921B) SamsungBrowser/28.0 Chrome/130',
      5,
      'Android with Samsung Internet',
    ],
    [
      'Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0',
      5,
      'Android with Firefox',
    ],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_0) Version/19.0 Safari/605.1.15',
      0,
      'Mac with Safari',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140 Safari/537.36 Edg/140',
      0,
      'Computer with Microsoft Edge',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140 Safari/537.36',
      0,
      'Computer with Chrome',
    ],
    [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0',
      0,
      'Computer with Firefox',
    ],
    ['Lynx/2.9', 0, 'This device'],
  ])('picks the steps for %s', (agent, touch, device) => {
    const guide = installGuide(agent, touch);
    expect(guide.device).toBe(device);
    expect(guide.steps.length).toBeGreaterThan(0);
  });
});

describe('runningAsApp', () => {
  it('detects an installed window and an iOS home screen app', () => {
    const view = (modes: string[], standalone?: boolean) =>
      ({
        navigator: { standalone },
        matchMedia: (query: string) => ({ matches: modes.some((mode) => query.includes(mode)) }),
      }) as unknown as Window;
    expect(runningAsApp(view([]))).toBe(false);
    expect(runningAsApp(view(['standalone']))).toBe(true);
    expect(runningAsApp(view(['window-controls-overlay']))).toBe(true);
    expect(runningAsApp(view([], true))).toBe(true);
    expect(runningAsApp({ navigator: {} } as unknown as Window)).toBe(false);
  });
});

describe('InstallButton', () => {
  it('uses the browser install prompt when one is offered', async () => {
    renderWithProviders(<InstallButton />);
    const { event, prompt } = promptEvent('accepted');
    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Install app' }));
    expect(prompt).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(useInstallState.getState().promptEvent).toBeNull();
  });

  it('shows the steps for this device when the browser has no prompt', async () => {
    renderWithProviders(<InstallButton />);
    await userEvent.click(screen.getByRole('button', { name: 'Install app' }));
    const dialog = screen.getByRole('dialog', { name: 'Install PrivacyGuard' });
    expect(dialog).toHaveTextContent('This device');
    expect(dialog).toHaveTextContent('over HTTPS');
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('hides once the app is installed or running as an app', () => {
    renderWithProviders(<InstallButton />);
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(screen.queryByRole('button', { name: 'Install app' })).not.toBeInTheDocument();
  });
});
