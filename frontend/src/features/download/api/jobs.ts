import { browserVault } from '@/features/vault';
import { api } from '@/lib/apiClient';
import type { HistoryEntry, ProcessEncryptResponse, ProtectRequest } from '@/types/api';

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

export function historyEntryFor(
  result: ProcessEncryptResponse,
  sourceName: string,
  createdAt: string,
): HistoryEntry {
  return {
    entry_id: result.job_id,
    created_at: createdAt,
    source_name: sourceName,
    output_name: result.downloads.protected.filename,
    format: result.format,
    rows: result.rows_processed,
    columns: result.protected_preview.columns.length,
    keys: result.keys,
    encrypted_columns: result.encrypted_columns,
    treatments: result.policy_applied
      .filter((item) => item.method !== 'none')
      .map(({ column, method }) => ({ column, method })),
    risk_before: { score: result.risk_before.score, level: result.risk_before.level },
    risk_after: { score: result.risk_after.score, level: result.risk_after.level },
    key_url: '',
  };
}

// Saves the new keys in this browser's key history; false if that failed.
export async function rememberKeys(
  result: ProcessEncryptResponse,
  sourceName: string,
): Promise<boolean> {
  if (!result.downloads.key) return false;
  try {
    const keyFile = await fetchKey(result.downloads.key.url);
    const entry = historyEntryFor(result, sourceName, new Date().toISOString());
    await browserVault().remember(entry, keyFile);
    return true;
  } catch {
    return false;
  }
}
