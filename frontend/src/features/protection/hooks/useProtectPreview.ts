import { useMutation } from '@tanstack/react-query';
import { useEffect } from 'react';

import { buildProtectRequest, useWorkflow } from '@/features/workflow';
import type { ApiError } from '@/lib/apiClient';
import type { ProtectPreviewResponse } from '@/types/api';

import { protectPreview } from '../api/protectPreview';

const DEBOUNCE_MS = 350;

export function useProtectPreview() {
  const file = useWorkflow((state) => state.file);
  const policy = useWorkflow((state) => state.policy);
  const options = useWorkflow((state) => state.options);
  const overrides = useWorkflow((state) => state.overrides);

  const mutation = useMutation<ProtectPreviewResponse, ApiError, void>({
    mutationFn: () => {
      const state = useWorkflow.getState();
      if (!state.file) throw new Error('No file is loaded.');
      return protectPreview(state.file.file_id, buildProtectRequest(state));
    },
  });

  const { mutate } = mutation;
  useEffect(() => {
    if (!file || Object.keys(policy).length === 0) return undefined;
    const timer = window.setTimeout(() => {
      mutate();
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [file, policy, options, overrides, mutate]);

  return mutation;
}
