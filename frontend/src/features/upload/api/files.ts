import { api } from '@/lib/apiClient';
import type { FileSummary } from '@/types/api';

export interface UploadOptions {
  sheet?: string | null;
  onProgress?: (percent: number) => void;
}

export async function uploadFile(file: File, options: UploadOptions = {}): Promise<FileSummary> {
  const body = new FormData();
  body.append('file', file);
  if (options.sheet) body.append('sheet', options.sheet);
  const response = await api.post<FileSummary>('/api/v1/files/upload', body, {
    onUploadProgress: (event) => {
      if (event.total) options.onProgress?.(Math.round((event.loaded / event.total) * 100));
    },
  });
  return response.data;
}

export async function previewFile(fileId: string, sheet: string | null): Promise<FileSummary> {
  const response = await api.get<FileSummary>(`/api/v1/files/${fileId}/preview`, {
    params: { sheet: sheet ?? undefined, limit: 20 },
  });
  return response.data;
}

export async function deleteFile(fileId: string): Promise<void> {
  await api.delete(`/api/v1/files/${fileId}`);
}
