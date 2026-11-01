import { api } from '@/lib/apiClient';
import type { ProcessEncryptResponse, ProtectRequest } from '@/types/api';

export async function processEncrypt(
  fileId: string,
  request: ProtectRequest,
): Promise<ProcessEncryptResponse> {
  const response = await api.post<ProcessEncryptResponse>(
    `/api/v1/files/${fileId}/process-encrypt`,
    request,
  );
  return response.data;
}

export async function fetchKey(url: string): Promise<string> {
  const response = await api.get<string>(url, { responseType: 'text' });
  return response.data.trim();
}

export async function purgeJob(jobId: string): Promise<void> {
  await api.delete(`/api/v1/jobs/${jobId}`);
}
