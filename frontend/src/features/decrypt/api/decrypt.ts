import { api } from '@/lib/apiClient';
import type { DecryptResponse } from '@/types/api';

export interface KeyInput {
  file: File | null;
  text: string;
}

export async function decryptFile(file: File, key: KeyInput): Promise<DecryptResponse> {
  const body = new FormData();
  body.append('file', file);
  if (key.file) body.append('key_file', key.file);
  else body.append('key', key.text.trim());
  const response = await api.post<DecryptResponse>('/api/v1/decrypt', body);
  return response.data;
}
