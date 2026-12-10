import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useWorkflow } from '@/features/workflow';
import { COMPACT_QUERY } from '@/hooks/useMediaQuery';
import { ApiError, api } from '@/lib/apiClient';
import { makeAnalysis, makeEntity, makeFile } from '@/test/factories';
import { renderWithProviders } from '@/test/render';

import { DetectionPanel, EntityTable } from './index';

beforeEach(() => {
  useWorkflow.getState().reset();
  useWorkflow.getState().setFile(makeFile());
});

describe('DetectionPanel', () => {
  it('analyzes the file once on arrival and shows the detected columns', async () => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({ data: makeAnalysis() });
    renderWithProviders(
      <StrictMode>
        <DetectionPanel />
      </StrictMode>,
    );
    expect(
      await screen.findByRole('table', { name: 'Detected sensitive columns' }),
    ).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(`/api/v1/files/${'a'.repeat(32)}/analyze`, {
      sheet: null,
      overrides: [],
    });
    expect(useWorkflow.getState().policy.cnic?.method).toBe('fernet');
  });

  it('shows an error with a retry when analysis fails', async () => {
    const post = vi
      .spyOn(api, 'post')
      .mockRejectedValueOnce(
        new ApiError('invalid_file', 'The file could not be read.', 422, 'req1'),
      )
      .mockResolvedValue({ data: makeAnalysis() });
    renderWithProviders(<DetectionPanel />);
    expect(await screen.findByRole('alert')).toHaveTextContent('The file could not be read.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('table', { name: 'Detected sensitive columns' }),
    ).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('re-analyzes with an override when a column is marked not sensitive', async () => {
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValueOnce({ data: makeAnalysis() })
      .mockResolvedValue({
        data: makeAnalysis({
          entities: [
            makeEntity({ column: 'name', entity_type: 'PERSON', category: 'direct_identifier' }),
          ],
        }),
      });
    renderWithProviders(<DetectionPanel />);
    await screen.findByRole('table', { name: 'Detected sensitive columns' });
    await userEvent.click(screen.getByRole('button', { name: 'Mark age as not sensitive' }));
    await waitFor(() => {
      expect(post).toHaveBeenLastCalledWith(expect.any(String), {
        sheet: null,
        overrides: [{ column: 'age', entity_type: null }],
      });
    });
    expect(useWorkflow.getState().overrides).toEqual({ age: null });
  });
});

describe('EntityTable', () => {
  const columns = ['name', 'cnic', 'age', 'notes'];
  const entities = makeAnalysis().entities;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows one card per detected column on phones and tablets', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === COMPACT_QUERY,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const onOverride = vi.fn();
    renderWithProviders(
      <EntityTable columns={columns} entities={entities} overrides={{}} onOverride={onOverride} />,
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Detected sensitive columns' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(entities.length);
    expect(within(list).getByRole('heading', { name: 'cnic' })).toBeInTheDocument();
    expect(within(list).getAllByRole('img', { name: /confidence/ })).toHaveLength(3);
    expect(within(list).getByLabelText('Entity type for cnic')).toBeInTheDocument();
    await userEvent.click(within(list).getByRole('button', { name: 'Mark cnic as not sensitive' }));
    expect(onOverride).toHaveBeenCalledWith('cnic', null);
  });

  it('lists detected columns with their category and confidence', () => {
    renderWithProviders(
      <EntityTable
        columns={columns}
        entities={entities}
        overrides={{}}
        onOverride={() => undefined}
      />,
    );
    const table = screen.getByRole('table', { name: 'Detected sensitive columns' });
    expect(within(table).getByRole('rowheader', { name: 'cnic' })).toBeInTheDocument();
    expect(within(table).getAllByText('CNIC').length).toBeGreaterThan(0);
    expect(within(table).getAllByRole('img', { name: /confidence/ })).toHaveLength(3);
    expect(screen.getByText('Critical identifier', { selector: 'span' })).toBeInTheDocument();
  });

  it('filters by category', async () => {
    renderWithProviders(
      <EntityTable
        columns={columns}
        entities={entities}
        overrides={{}}
        onOverride={() => undefined}
      />,
    );
    await userEvent.click(screen.getByRole('radio', { name: /Quasi-identifier/ }));
    const table = screen.getByRole('table', { name: 'Detected sensitive columns' });
    expect(within(table).queryByRole('rowheader', { name: 'cnic' })).not.toBeInTheDocument();
    expect(within(table).getByRole('rowheader', { name: 'age' })).toBeInTheDocument();
  });

  it('offers undetected columns and lets the user undo a not-sensitive mark', async () => {
    const onOverride = vi.fn();
    renderWithProviders(
      <EntityTable
        columns={columns}
        entities={entities}
        overrides={{ notes: null }}
        onOverride={onOverride}
      />,
    );
    expect(screen.getByText('Marked not sensitive')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Detect again' }));
    expect(onOverride).toHaveBeenCalledWith('notes', undefined);
  });

  it('explains when nothing was found', () => {
    renderWithProviders(
      <EntityTable columns={['a']} entities={[]} overrides={{}} onOverride={() => undefined} />,
    );
    expect(screen.getByRole('heading', { name: 'No sensitive columns found' })).toBeInTheDocument();
  });
});
