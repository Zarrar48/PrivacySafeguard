import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useWorkflow } from '@/features/workflow';
import { api } from '@/lib/apiClient';
import { makeAnalysis, makeFile, makeResult } from '@/test/factories';
import { renderWithProviders } from '@/test/render';

import DecryptPage from './DecryptPage';
import HomePage from './HomePage';
import NotFoundPage from './NotFoundPage';
import ProtectPage from './ProtectPage';

beforeEach(() => {
  useWorkflow.getState().reset();
});

describe('HomePage', () => {
  it('leads with the tagline and the three actions', () => {
    renderWithProviders(<HomePage />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Share the data. Not the identities.' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Protect & Encrypt' })).toHaveAttribute(
      'href',
      '/protect',
    );
    expect(screen.getByRole('link', { name: 'Decrypt' })).toHaveAttribute('href', '/decrypt');
    expect(screen.getByRole('button', { name: 'Try with sample data' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: /before and after protection/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'How it works' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(8);
  });

  it('loads the sample file into the workflow', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue({ ok: true, blob: () => Promise.resolve(new Blob(['name\nAli\n'])) }),
    );
    vi.spyOn(api, 'post').mockResolvedValue({ data: makeFile({ filename: 'sample.csv' }) });
    renderWithProviders(<HomePage />);
    await userEvent.click(screen.getByRole('button', { name: 'Try with sample data' }));
    await waitFor(() => {
      expect(useWorkflow.getState().file?.filename).toBe('sample.csv');
    });
    expect(fetch).toHaveBeenCalledWith('/sample/sample.csv');
  });

  it('explains when the sample cannot be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
    renderWithProviders(<HomePage />);
    await userEvent.click(screen.getByRole('button', { name: 'Try with sample data' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The sample file could not be loaded',
    );
  });
});

describe('ProtectPage', () => {
  it('starts at the upload step with the rail', () => {
    renderWithProviders(<ProtectPage />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Protect & Encrypt' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Upload a file' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Workflow steps' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Upload/ })).toHaveAttribute('aria-current', 'step');
  });

  it('shows the preview after a file is loaded and walks forward', async () => {
    useWorkflow.getState().setFile(makeFile());
    vi.spyOn(api, 'post').mockResolvedValue({ data: makeAnalysis() });
    renderWithProviders(<ProtectPage />);
    expect(screen.getByRole('heading', { name: 'Check your data' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Find sensitive data' }));
    expect(await screen.findByRole('heading', { name: 'What was found' })).toBeInTheDocument();
    await screen.findByRole('table', { name: 'Detected sensitive columns' });
    await userEvent.click(screen.getByRole('button', { name: 'See the risk' }));
    expect(await screen.findByRole('heading', { name: 'Privacy risk' })).toBeInTheDocument();
  });

  it('lets the user step back through reachable steps from the rail', async () => {
    useWorkflow.getState().setFile(makeFile());
    useWorkflow.getState().setAnalysis(makeAnalysis());
    useWorkflow.getState().goTo('risk');
    renderWithProviders(<ProtectPage />);
    await userEvent.click(screen.getByRole('button', { name: /Preview/ }));
    expect(screen.getByRole('heading', { name: 'Check your data' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Download/ })).toBeDisabled();
  });

  it('shows the download step with the audit report once there is a result', () => {
    useWorkflow.getState().setFile(makeFile());
    useWorkflow.getState().setAnalysis(makeAnalysis());
    useWorkflow.getState().setResult(makeResult());
    vi.spyOn(api, 'get').mockImplementation((url: string) =>
      Promise.resolve({ data: url.endsWith('/key') ? 'k'.repeat(44) : { schema_version: 1 } }),
    );
    renderWithProviders(<ProtectPage />);
    expect(screen.getByRole('heading', { name: 'Your files are ready' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Audit summary' })).toBeInTheDocument();
  });
});

describe('DecryptPage and NotFoundPage', () => {
  it('renders the decrypt page', () => {
    renderWithProviders(<DecryptPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Decrypt' })).toBeInTheDocument();
  });

  it('points lost visitors home', () => {
    renderWithProviders(<NotFoundPage />);
    expect(screen.getByRole('link', { name: 'Go to home' })).toHaveAttribute('href', '/');
  });
});
