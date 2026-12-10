import { api } from '@/lib/apiClient';

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadFromApi(
  url: string,
  filename: string,
  headers?: Record<string, string>,
): Promise<void> {
  const response = await api.get<Blob>(url, { responseType: 'blob', headers });
  saveBlob(response.data, filename);
}

export async function fetchText(url: string): Promise<string> {
  const response = await api.get<string>(url, { responseType: 'text' });
  return response.data;
}
