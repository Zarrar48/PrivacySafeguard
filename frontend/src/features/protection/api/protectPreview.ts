import { api } from '@/lib/apiClient';
import type { ProtectPreviewResponse, ProtectRequest } from '@/types/api';

export async function protectPreview(
  fileId: string,
  request: ProtectRequest,
): Promise<ProtectPreviewResponse> {
  const response = await api.post<ProtectPreviewResponse>(
    `/api/v1/files/${fileId}/protect-preview`,
    request,
  );
  return response.data;
}
