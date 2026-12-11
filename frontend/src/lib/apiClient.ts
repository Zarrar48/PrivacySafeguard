import axios, { AxiosError } from 'axios';

import { isHosted } from './hosting';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly requestId: string | null;

  constructor(code: string, message: string, status: number, requestId: string | null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.requestId = requestId;
  }
}

const OFFLINE_MESSAGE =
  'Cannot reach the PrivacyGuard backend. Start it with "npm run dev" and try again.';
const HOSTED_OFFLINE_MESSAGE =
  'Cannot reach the PrivacyGuard server. Check your connection and try again in a minute.';
const GENERIC_MESSAGE = 'Something went wrong. Try again.';

interface Envelope {
  error?: { code?: string; message?: string; request_id?: string };
}

async function readEnvelope(data: unknown): Promise<Envelope> {
  try {
    if (data instanceof Blob) return JSON.parse(await data.text()) as Envelope;
    if (typeof data === 'object' && data !== null) return data;
  } catch {
    return {};
  }
  return {};
}

export async function toApiError(error: unknown): Promise<ApiError> {
  if (error instanceof ApiError) return error;
  if (error instanceof AxiosError) {
    if (!error.response) {
      const message = isHosted() ? HOSTED_OFFLINE_MESSAGE : OFFLINE_MESSAGE;
      return new ApiError('network_error', message, 0, null);
    }
    const { error: body } = await readEnvelope(error.response.data);
    return new ApiError(
      body?.code ?? 'unknown_error',
      body?.message ?? GENERIC_MESSAGE,
      error.response.status,
      body?.request_id ?? null,
    );
  }
  return new ApiError('unknown_error', GENERIC_MESSAGE, 0, null);
}

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? '',
  timeout: 600_000,
});

api.interceptors.response.use(
  (response) => response,
  async (error: unknown) => Promise.reject(await toApiError(error)),
);

export function isApiError(error: unknown, code?: string): error is ApiError {
  return error instanceof ApiError && (code === undefined || error.code === code);
}
