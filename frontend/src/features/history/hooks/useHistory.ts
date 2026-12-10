import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { forgetSessionOn, useVaultToken } from '@/features/vault';
import type { ApiError } from '@/lib/apiClient';
import { toast } from '@/lib/toast';
import type { HistoryEntry } from '@/types/api';

import { deleteEntry, downloadSavedKey, keyFilename, listHistory } from '../api/history';

export const HISTORY_KEY = ['history'];

export function useHistory() {
  const token = useVaultToken();
  return useQuery<HistoryEntry[], ApiError>({
    queryKey: [...HISTORY_KEY, token],
    queryFn: async () => {
      try {
        return await listHistory(token ?? '');
      } catch (error) {
        forgetSessionOn(error);
        throw error;
      }
    },
    enabled: token !== null,
    retry: false,
  });
}

export function useSavedKeyDownload() {
  const token = useVaultToken();
  return useMutation<void, ApiError, HistoryEntry>({
    mutationFn: (entry) => downloadSavedKey(token ?? '', entry),
    onSuccess: (_, entry) => {
      toast.success(`Downloaded ${keyFilename(entry)}`);
    },
    onError: (error) => {
      forgetSessionOn(error);
      toast.error(error.message);
    },
  });
}

export function useDeleteEntry() {
  const token = useVaultToken();
  const client = useQueryClient();
  return useMutation<void, ApiError, string>({
    mutationFn: (entryId) => deleteEntry(token ?? '', entryId),
    onSuccess: () => {
      toast.success('The saved key was deleted.');
      void client.invalidateQueries({ queryKey: HISTORY_KEY });
    },
    onError: (error) => {
      forgetSessionOn(error);
      toast.error(error.message);
    },
  });
}
