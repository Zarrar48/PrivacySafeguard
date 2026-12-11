import { bearer, browserVault } from '@/features/vault';
import { api } from '@/lib/apiClient';
import { downloadFromApi, saveBlob } from '@/lib/download';
import { isHosted } from '@/lib/hosting';
import type { HistoryEntry, HistoryResponse } from '@/types/api';

export async function listHistory(token: string): Promise<HistoryEntry[]> {
  if (isHosted()) return browserVault().list(token);
  const response = await api.get<HistoryResponse>('/api/v1/history', { headers: bearer(token) });
  return response.data.entries;
}

export function keyFilename(entry: Pick<HistoryEntry, 'source_name'>): string {
  const dot = entry.source_name.lastIndexOf('.');
  const stem = dot > 0 ? entry.source_name.slice(0, dot) : entry.source_name;
  return `${stem}.key`;
}

export async function downloadSavedKey(token: string, entry: HistoryEntry): Promise<void> {
  if (isHosted()) {
    const text = await browserVault().keyFile(token, entry.entry_id);
    saveBlob(new Blob([text], { type: 'application/json' }), keyFilename(entry));
    return;
  }
  await downloadFromApi(entry.key_url, keyFilename(entry), bearer(token));
}

export async function deleteEntry(token: string, entryId: string): Promise<void> {
  if (isHosted()) {
    await browserVault().remove(token, entryId);
    return;
  }
  await api.delete(`/api/v1/history/${entryId}`, { headers: bearer(token) });
}
