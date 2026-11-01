import { api } from '@/lib/apiClient';
import type { AuditReportData } from '@/types/api';

export async function fetchAudit(url: string): Promise<AuditReportData> {
  const response = await api.get<AuditReportData>(url);
  return response.data;
}
