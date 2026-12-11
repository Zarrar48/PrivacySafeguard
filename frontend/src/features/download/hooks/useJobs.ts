import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { buildProtectRequest, useWorkflow } from '@/features/workflow';
import type { ApiError } from '@/lib/apiClient';
import { downloadFromApi, saveBlob } from '@/lib/download';
import { isHosted } from '@/lib/hosting';
import { toast } from '@/lib/toast';
import type { ProcessEncryptResponse } from '@/types/api';

import { fetchKey, processEncrypt, purgeJob, rememberKeys } from '../api/jobs';

export const PROCESS_KEY = ['process'];

export function useProcessEncrypt() {
  const setResult = useWorkflow((state) => state.setResult);
  return useMutation<ProcessEncryptResponse, ApiError, void>({
    mutationKey: PROCESS_KEY,
    mutationFn: async () => {
      const state = useWorkflow.getState();
      if (!state.file) throw new Error('No file is loaded.');
      const result = await processEncrypt(state.file.file_id, buildProtectRequest(state));
      if (!isHosted()) return result;
      return { ...result, key_saved: await rememberKeys(result, state.file.filename) };
    },
    onSuccess: setResult,
  });
}

export function useKeyText(jobId: string, url: string, enabled: boolean) {
  return useQuery<string, ApiError>({
    queryKey: ['key', jobId],
    queryFn: () => fetchKey(url),
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
}

export function useDownload() {
  return useMutation<void, ApiError, { url: string; filename: string }>({
    mutationFn: ({ url, filename }) => downloadFromApi(url, filename),
    onSuccess: (_, { filename }) => {
      toast.success(`Downloaded ${filename}`);
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });
}

export function saveKey(text: string, filename: string): void {
  saveBlob(new Blob([`${text}\n`], { type: 'text/plain' }), filename);
  toast.success(`Downloaded ${filename}`);
}

export function useStartOver(): () => void {
  const reset = useWorkflow((state) => state.reset);
  const client = useQueryClient();
  return () => {
    client.removeQueries({ queryKey: ['key'] });
    client.removeQueries({ queryKey: ['audit'] });
    reset();
  };
}

export function usePurge() {
  const startOver = useStartOver();
  return useMutation<void, ApiError, string>({
    mutationFn: purgeJob,
    onSuccess: () => {
      toast.success('The files were deleted. The key stays in your key history.');
      startOver();
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });
}
