import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/apiClient';
import { makeFile } from '@/test/factories';
import { renderWithProviders } from '@/test/render';

import { DatasetPreview } from './index';

describe('DatasetPreview', () => {
  it('summarizes the file and shows a labelled table of the first rows', () => {
    renderWithProviders(<DatasetPreview file={makeFile()} onSheetChange={() => undefined} />);
    expect(screen.getByText('sample.csv')).toBeInTheDocument();
    expect(screen.getByText('288 B')).toBeInTheDocument();
    const table = screen.getByRole('table', { name: 'Preview of sample.csv' });
    expect(table).toHaveAttribute('aria-rowcount', '4');
    expect(within(table).getAllByRole('columnheader')).toHaveLength(3);
    expect(within(table).getByRole('cell', { name: 'Ahmad Ibrahim' })).toBeInTheDocument();
    expect(screen.getByText(/Showing the first 3 rows of 3/)).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Sheet' })).not.toBeInTheDocument();
  });

  it('shows column statistics on request', async () => {
    renderWithProviders(<DatasetPreview file={makeFile()} onSheetChange={() => undefined} />);
    await userEvent.click(screen.getByRole('button', { name: 'Statistics for age' }));
    const popover = await screen.findByText('Unique');
    expect(popover.closest('dl')).toHaveTextContent('integer');
    expect(popover.closest('dl')).toHaveTextContent('Missing0');
  });

  it('offers a sheet selector for workbooks', () => {
    const file = makeFile({
      format: 'xlsx',
      selected_sheet: 'Students',
      sheets: [
        { name: 'Students', row_count: 3, column_count: 3 },
        { name: 'Notes', row_count: 1, column_count: 1 },
      ],
    });
    renderWithProviders(<DatasetPreview file={file} onSheetChange={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Sheet' })).toHaveTextContent('Students (3 rows)');
  });

  it('reports a sheet that could not be opened', () => {
    renderWithProviders(
      <DatasetPreview
        file={makeFile()}
        onSheetChange={() => undefined}
        sheetError={new ApiError('invalid_file', 'The file contains no data.', 422, 'r1')}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('The file contains no data.');
  });
});
