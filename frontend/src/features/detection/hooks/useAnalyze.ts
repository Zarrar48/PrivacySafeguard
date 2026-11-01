import { useMutation } from '@tanstack/react-query';
import { useEffect } from 'react';

import { overridesPayload, useWorkflow } from '@/features/workflow';
import type { ApiError } from '@/lib/apiClient';
import type { AnalyzeResponse } from '@/types/api';

import { analyzeFile } from '../api/analyze';

export function useAnalyze(autoRun: boolean) {
  const file = useWorkflow((state) => state.file);
  const analysis = useWorkflow((state) => state.analysis);
  const setAnalysis = useWorkflow((state) => state.setAnalysis);

  const mutation = useMutation<AnalyzeResponse, ApiError, void>({
    mutationFn: () => {
      const { file: current, overrides } = useWorkflow.getState();
      if (!current) throw new Error('No file is loaded.');
      return analyzeFile(current.file_id, current.selected_sheet, overridesPayload(overrides));
    },
    onSuccess: setAnalysis,
  });

  const { mutate, isIdle } = mutation;
  useEffect(() => {
    if (autoRun && file && !analysis && isIdle) mutate();
  }, [autoRun, file, analysis, isIdle, mutate]);

  return mutation;
}
