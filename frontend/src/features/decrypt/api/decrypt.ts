import { bearer } from '@/features/vault';
import { api } from '@/lib/apiClient';
import type { DecryptResponse } from '@/types/api';

export type KeyInput =
  | { source: 'file'; file: File }
  | { source: 'paste'; text: string }
  | { source: 'saved'; token: string };

export async function decryptFile(file: File, key: KeyInput): Promise<DecryptResponse> {
  const body = new FormData();
  body.append('file', file);
  if (key.source === 'file') body.append('key_file', key.file);
  else if (key.source === 'paste') body.append('key', key.text.trim());
  else body.append('use_saved_key', 'true');
  const headers = key.source === 'saved' ? bearer(key.token) : {};
  const response = await api.post<DecryptResponse>('/api/v1/decrypt', body, { headers });
  return response.data;
}
