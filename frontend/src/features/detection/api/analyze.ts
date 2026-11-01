import { api } from '@/lib/apiClient';
import type { AnalyzeResponse, Override } from '@/types/api';

export async function analyzeFile(
  fileId: string,
  sheet: string | null,
  overrides: Override[],
): Promise<AnalyzeResponse> {
  const response = await api.post<AnalyzeResponse>(`/api/v1/files/${fileId}/analyze`, {
    sheet,
    overrides,
  });
  return response.data;
}
