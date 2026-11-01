import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';

import { useWorkflow } from '@/features/workflow';
import type { ApiError } from '@/lib/apiClient';
import type { FileSummary } from '@/types/api';

import { previewFile, uploadFile } from '../api/files';

export function useUpload(onUploaded?: (summary: FileSummary) => void) {
  const setFile = useWorkflow((state) => state.setFile);
  const [progress, setProgress] = useState<number | null>(null);
  const mutation = useMutation<FileSummary, ApiError, File>({
    mutationFn: (file) => uploadFile(file, { onProgress: setProgress }),
    onMutate: () => {
      setProgress(0);
    },
    onSuccess: (summary) => {
      setFile(summary);
      onUploaded?.(summary);
    },
    onSettled: () => {
      setProgress(null);
    },
  });
  return { ...mutation, progress };
}

export function useSampleUpload(onUploaded?: (summary: FileSummary) => void) {
  const upload = useUpload(onUploaded);
  const mutation = useMutation<FileSummary, ApiError | Error, void>({
    mutationFn: async () => {
      const response = await fetch('/sample/sample.csv');
      if (!response.ok) throw new Error('The sample file could not be loaded.');
      const blob = await response.blob();
      return upload.mutateAsync(new File([blob], 'sample.csv', { type: 'text/csv' }));
    },
  });
  return mutation;
}

export function useSheetPreview() {
  const replaceSheet = useWorkflow((state) => state.replaceSheet);
  return useMutation<FileSummary, ApiError, { fileId: string; sheet: string }>({
    mutationFn: ({ fileId, sheet }) => previewFile(fileId, sheet),
    onSuccess: (summary) => {
      replaceSheet(summary);
    },
  });
}
