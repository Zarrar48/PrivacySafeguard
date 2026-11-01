import { api } from '@/lib/apiClient';
import type { HealthResponse } from '@/types/api';

export async function getHealth(): Promise<HealthResponse> {
  const response = await api.get<HealthResponse>('/health', { timeout: 4000 });
  return response.data;
}
