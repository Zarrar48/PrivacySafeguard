import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useWorkflow } from '@/features/workflow';
import { api } from '@/lib/apiClient';
import { makeAnalysis, makeApplied, makeFile, makeRisk } from '@/test/factories';
import { renderWithProviders } from '@/test/render';
import type { ProtectPreviewResponse } from '@/types/api';

import { PRESET_IDS, ProtectionPanel, buildPreset } from './index';

function previewResponse(): ProtectPreviewResponse {
  return {
    columns: ['name', 'cnic', 'age'],
    rows: [['PG1.0123456789ab.gAAAAA', 'PGR.ba9876543210.c2VhbGVk', '21']],
    policy_applied: [makeApplied()],
    risk_before: makeRisk(95, 'critical'),
    risk_after: makeRisk(27, 'medium'),
  };
}

beforeEach(() => {
  useWorkflow.getState().reset();
  useWorkflow.getState().setFile(makeFile());
  useWorkflow.getState().setAnalysis(makeAnalysis());
});

describe('presets', () => {
  const analysis = makeAnalysis();

  it('offers one preset per cipher', () => {
    expect(PRESET_IDS).toEqual(['fernet', 'rsa', 'saes', 'vigenere', 'monoalphabetic']);
  });

  it('uses the chosen cipher for every suggested column', () => {
    const preset = buildPreset('rsa', analysis.suggested_policy);
    expect(preset).toEqual({
      name: { method: 'rsa' },
      cnic: { method: 'rsa' },
      age: { method: 'rsa' },
    });
  });

  it('keeps the columns the backend suggests keeping', () => {
    const suggested = [...analysis.suggested_policy, { column: 'dept', method: 'none' as const }];
    expect(buildPreset('saes', suggested).dept).toEqual({ method: 'none' });
  });
});

describe('ProtectionPanel', () => {
  it('shows the live before and after sample and the projected risk', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: previewResponse() });
    renderWithProviders(<ProtectionPanel />);
    await waitFor(() => {
      expect(screen.getByText('PGR.ba9876543210.c2VhbGVk')).toBeInTheDocument();
    });
    expect(screen.getByText('35202-1234567-1')).toBeInTheDocument();
    const body = post.mock.calls[0]?.[1];
    expect(post).toHaveBeenCalledWith(
      `/api/v1/files/${'a'.repeat(32)}/protect-preview`,
      expect.objectContaining({
        policy: expect.arrayContaining([{ column: 'cnic', method: 'fernet' }]),
      }),
    );
    expect(body).not.toHaveProperty('options');
    const meters = screen.getAllByRole('meter', { name: 'Privacy risk score' });
    expect(meters[0]).toHaveAttribute('aria-valuenow', '27');
    const presets = screen.getByRole('radiogroup', { name: 'Cipher for every sensitive column' });
    expect(within(presets).getByRole('radio', { name: 'Fernet' })).toBeChecked();
  });

  it('changing a cipher updates the policy and asks for a new preview', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: previewResponse() });
    renderWithProviders(<ProtectionPanel />);
    await waitFor(() => {
      expect(post).toHaveBeenCalledTimes(1);
    });
    const group = screen.getByRole('radiogroup', { name: 'Cipher for cnic' });
    await userEvent.click(within(group).getByRole('radio', { name: 'RSA' }));
    expect(useWorkflow.getState().policy.cnic?.method).toBe('rsa');
    await waitFor(() => {
      expect(post).toHaveBeenCalledTimes(2);
    });
    const presets = screen.getByRole('radiogroup', { name: 'Cipher for every sensitive column' });
    expect(within(presets).getByRole('radio', { name: 'Fernet' })).not.toBeChecked();
    expect(screen.getByText(/Mixed ciphers/)).toBeInTheDocument();
  });

  it('applies one cipher to every sensitive column', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: previewResponse() });
    renderWithProviders(<ProtectionPanel />);
    const presets = screen.getByRole('radiogroup', { name: 'Cipher for every sensitive column' });
    await userEvent.click(within(presets).getByRole('radio', { name: 'Vigenère' }));
    const policy = useWorkflow.getState().policy;
    expect(Object.values(policy).map((choice) => choice.method)).toEqual([
      'vigenere',
      'vigenere',
      'vigenere',
    ]);
  });

  it('offers only reversible choices', () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: previewResponse() });
    renderWithProviders(<ProtectionPanel />);
    const group = screen.getByRole('radiogroup', { name: 'Cipher for name' });
    expect(
      within(group)
        .getAllByRole('radio')
        .map((radio) => radio.textContent),
    ).toEqual(['Keep', 'Fernet', 'RSA', 'S-AES', 'Vigenère', 'Monoalphabetic']);
  });

  it('warns when a teaching cipher is chosen', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: previewResponse() });
    renderWithProviders(<ProtectionPanel />);
    const group = screen.getByRole('radiogroup', { name: 'Cipher for cnic' });
    await userEvent.click(within(group).getByRole('radio', { name: 'Monoalphabetic' }));
    expect(screen.getByText(/letter frequencies give the key away/)).toBeInTheDocument();
  });

  it('shows an error when the preview fails', async () => {
    const { ApiError } = await import('@/lib/apiClient');
    vi.spyOn(api, 'post').mockRejectedValue(
      new ApiError('validation_error', 'The request is invalid.', 422, 'r9'),
    );
    renderWithProviders(<ProtectionPanel />);
    expect(await screen.findByText('The request is invalid.')).toBeInTheDocument();
  });
});
