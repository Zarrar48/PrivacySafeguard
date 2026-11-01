import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useWorkflow } from '@/features/workflow';
import { api } from '@/lib/apiClient';
import { makeAnalysis, makeApplied, makeFile, makeRisk } from '@/test/factories';
import { renderWithProviders } from '@/test/render';
import type { ProtectPreviewResponse } from '@/types/api';

import { GENERALIZABLE, ProtectionPanel, buildPreset } from './index';

function previewResponse(): ProtectPreviewResponse {
  return {
    columns: ['name', 'cnic', 'age'],
    rows: [['USER_001', '35202-*******-*', '18-25']],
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

  it('recommended follows the backend suggestion', () => {
    const preset = buildPreset('recommended', analysis.entities, analysis.suggested_policy);
    expect(preset.cnic?.method).toBe('mask');
    expect(preset.name?.method).toBe('pseudonymize');
  });

  it('maximum privacy redacts identifiers and generalizes only what can be generalized', () => {
    const preset = buildPreset('maximum', analysis.entities, analysis.suggested_policy);
    expect(preset.cnic?.method).toBe('redact');
    expect(preset.name?.method).toBe('redact');
    expect(preset.age?.method).toBe('generalize');
  });

  it('analytics friendly keeps finer ranges', () => {
    const entities = [
      ...analysis.entities,
      { ...analysis.entities[0]!, column: 'email', entity_type: 'EMAIL_ADDRESS' as const },
      { ...analysis.entities[0]!, column: 'salary', entity_type: 'SALARY' as const },
    ];
    const suggested = [
      ...analysis.suggested_policy,
      { column: 'email', method: 'hash' as const, params: {} },
      { column: 'salary', method: 'generalize' as const, params: {} },
    ];
    const preset = buildPreset('analytics', entities, suggested);
    expect(preset.age).toEqual({ method: 'generalize', params: { band_size: '5' } });
    expect(preset.salary).toEqual({ method: 'generalize', params: { band_size: '10000' } });
    expect(preset.email?.method).toBe('pseudonymize');
  });

  it('knows which entity types can be generalized', () => {
    expect(GENERALIZABLE.has('AGE')).toBe(true);
    expect(GENERALIZABLE.has('PERSON')).toBe(false);
  });
});

describe('ProtectionPanel', () => {
  it('shows the live before and after sample and the projected risk', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: previewResponse() });
    renderWithProviders(<ProtectionPanel />);
    await waitFor(() => {
      expect(screen.getByText('35202-*******-*')).toBeInTheDocument();
    });
    expect(screen.getByText('35202-1234567-1')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(
      `/api/v1/files/${'a'.repeat(32)}/protect-preview`,
      expect.objectContaining({
        options: { salted_hash: true, redaction_text: 'REDACTED' },
        policy: expect.arrayContaining([{ column: 'cnic', method: 'mask', params: {} }]),
      }),
    );
    const meters = screen.getAllByRole('meter', { name: 'Privacy risk score' });
    expect(meters[0]).toHaveAttribute('aria-valuenow', '27');
    expect(screen.getByRole('radio', { name: 'Recommended' })).toBeChecked();
  });

  it('changing a method updates the policy and asks for a new preview', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: previewResponse() });
    renderWithProviders(<ProtectionPanel />);
    await waitFor(() => {
      expect(post).toHaveBeenCalledTimes(1);
    });
    const group = screen.getByRole('radiogroup', { name: 'Protection for cnic' });
    await userEvent.click(within(group).getByRole('radio', { name: 'Redact' }));
    expect(useWorkflow.getState().policy.cnic?.method).toBe('redact');
    await waitFor(() => {
      expect(post).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByRole('radio', { name: 'Recommended' })).not.toBeChecked();
    expect(screen.getByText(/Custom choices/)).toBeInTheDocument();
  });

  it('applies a preset', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: previewResponse() });
    renderWithProviders(<ProtectionPanel />);
    await userEvent.click(screen.getByRole('radio', { name: 'Maximum privacy' }));
    expect(useWorkflow.getState().policy.cnic?.method).toBe('redact');
  });

  it('disables generalizing for types without a rule', () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: previewResponse() });
    renderWithProviders(<ProtectionPanel />);
    const group = screen.getByRole('radiogroup', { name: 'Protection for name' });
    expect(within(group).getByRole('radio', { name: 'Generalize' })).toBeDisabled();
  });

  it('warns about unsalted hashes and records the choice', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: previewResponse() });
    renderWithProviders(<ProtectionPanel />);
    await userEvent.click(screen.getByRole('switch', { name: 'Salted hashes' }));
    expect(useWorkflow.getState().options.saltedHash).toBe(false);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unsalted hashes are identical in every file',
    );
  });

  it('validates the band size and only stores valid values', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: previewResponse() });
    renderWithProviders(<ProtectionPanel />);
    const input = screen.getByLabelText('Band size');
    await userEvent.type(input, 'abc');
    expect(screen.getByText('Enter a whole number from 1 to 999999.')).toBeInTheDocument();
    expect(useWorkflow.getState().policy.age?.params).toEqual({});
    await userEvent.clear(input);
    await userEvent.type(input, '10');
    expect(useWorkflow.getState().policy.age?.params).toEqual({ band_size: '10' });
  });

  it('captures a replacement text for redaction', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: previewResponse() });
    renderWithProviders(<ProtectionPanel />);
    act(() => {
      useWorkflow.getState().setPolicy('cnic', { method: 'redact', params: {} });
    });
    const field = await screen.findByLabelText('Replacement text');
    await userEvent.type(field, 'GONE');
    expect(useWorkflow.getState().policy.cnic?.params).toEqual({ text: 'GONE' });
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
