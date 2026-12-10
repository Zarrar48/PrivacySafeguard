import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useWorkflow } from '@/features/workflow';
import { ApiError, api } from '@/lib/apiClient';
import { makeFile } from '@/test/factories';
import { renderWithProviders } from '@/test/render';

import { FileDropzone } from './index';

beforeEach(() => {
  useWorkflow.getState().reset();
});

function csv(name = 'people.csv', size?: number): File {
  const file = new File(['a,b\n1,2\n'], name, { type: 'text/csv' });
  if (size) Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('FileDropzone', () => {
  it('uploads a chosen file and moves the workflow to the preview step', async () => {
    const post = vi
      .spyOn(api, 'post')
      .mockResolvedValue({ data: makeFile({ filename: 'people.csv' }) });
    const onUploaded = vi.fn();
    renderWithProviders(<FileDropzone onUploaded={onUploaded} />);
    await userEvent.upload(screen.getByLabelText('Drop a file here'), csv());
    await waitFor(() => {
      expect(onUploaded).toHaveBeenCalled();
    });
    expect(post).toHaveBeenCalledWith(
      '/api/v1/files/upload',
      expect.any(FormData),
      expect.anything(),
    );
    expect(useWorkflow.getState().file?.filename).toBe('people.csv');
    expect(useWorkflow.getState().step).toBe('preview');
  });

  it('rejects unsupported types before anything is sent', async () => {
    const post = vi.spyOn(api, 'post');
    renderWithProviders(<FileDropzone />);
    const user = userEvent.setup({ applyAccept: false });
    await user.upload(
      screen.getByLabelText('Drop a file here'),
      new File(['x'], 'report.pdf', { type: 'application/pdf' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only .csv, .tsv, .txt, .xlsx and .xls files are supported',
    );
    expect(post).not.toHaveBeenCalled();
  });

  it('rejects files over the size limit', async () => {
    vi.spyOn(api, 'post');
    renderWithProviders(<FileDropzone />);
    fireEvent.change(screen.getByLabelText('Drop a file here'), {
      target: { files: [csv('huge.csv', 201 * 1024 * 1024)] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('larger than 200 MB');
  });

  it('shows the backend error and lets the user retry', async () => {
    const post = vi
      .spyOn(api, 'post')
      .mockRejectedValueOnce(
        new ApiError(
          'invalid_file',
          'The file could not be read as a valid dataset.',
          422,
          'abc12345',
        ),
      )
      .mockResolvedValue({ data: makeFile() });
    renderWithProviders(<FileDropzone />);
    await userEvent.upload(screen.getByLabelText('Drop a file here'), csv());
    expect(
      await screen.findByText('The file could not be read as a valid dataset.'),
    ).toBeInTheDocument();
    expect(screen.getByText(/abc12345/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => {
      expect(useWorkflow.getState().file).not.toBeNull();
    });
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('lets the user remove the chosen file', async () => {
    vi.spyOn(api, 'post').mockRejectedValue(new ApiError('x', 'Nope', 422, null));
    renderWithProviders(<FileDropzone />);
    await userEvent.upload(screen.getByLabelText('Drop a file here'), csv('people.csv'));
    await screen.findByText('Nope');
    await userEvent.click(screen.getByRole('button', { name: 'Remove people.csv' }));
    expect(screen.queryByText('Nope')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose a file' })).toBeInTheDocument();
  });
});
