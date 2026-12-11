import { bearer, browserVault } from '@/features/vault';
import { api } from '@/lib/apiClient';
import { isHosted } from '@/lib/hosting';
import type { DecryptResponse } from '@/types/api';

export type KeyInput =
  | { source: 'file'; file: File }
  | { source: 'paste'; text: string }
  | { source: 'saved'; token: string };

// A hosted server keeps no keys, so the browser sends the ones it saved.
async function appendKey(body: FormData, key: KeyInput): Promise<Record<string, string>> {
  if (key.source === 'file') body.append('key_file', key.file);
  else if (key.source === 'paste') body.append('key', key.text.trim());
  else if (isHosted()) {
    const merged = await browserVault().mergedKeys(key.token);
    body.append('key_file', new Blob([merged], { type: 'application/json' }), 'saved.key');
  } else {
    body.append('use_saved_key', 'true');
    return bearer(key.token);
  }
  return {};
}

export async function decryptFile(file: File, key: KeyInput): Promise<DecryptResponse> {
  const body = new FormData();
  body.append('file', file);
  const headers = await appendKey(body, key);
  const response = await api.post<DecryptResponse>('/api/v1/decrypt', body, { headers });
  return response.data;
}
