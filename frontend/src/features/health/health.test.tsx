import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { api } from '@/lib/apiClient';
import { renderWithProviders } from '@/test/render';

import { BackendStatus, OfflineBanner } from './index';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('backend status', () => {
  it('shows a connected backend', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { status: 'ok', version: '1.0.0' } });
    renderWithProviders(
      <>
        <BackendStatus />
        <OfflineBanner />
      </>,
    );
    expect(await screen.findByText('Backend connected')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('explains how to start an offline backend and retries on request', async () => {
    const get = vi.spyOn(api, 'get').mockRejectedValue(new Error('offline'));
    renderWithProviders(
      <>
        <BackendStatus />
        <OfflineBanner />
      </>,
    );
    expect(await screen.findByText('Backend offline')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('npm run dev');
    get.mockResolvedValue({ data: { status: 'ok', version: '1.0.0' } });
    await userEvent.click(screen.getByRole('button', { name: 'Retry connection' }));
    await waitFor(() => {
      expect(screen.getByText('Backend connected')).toBeInTheDocument();
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a checking state first', () => {
    vi.spyOn(api, 'get').mockReturnValue(new Promise(() => undefined));
    renderWithProviders(<BackendStatus />);
    expect(screen.getByText('Checking backend')).toBeInTheDocument();
  });
});
