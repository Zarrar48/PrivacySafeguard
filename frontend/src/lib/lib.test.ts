import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, it, vi } from 'vitest';

import { ApiError, isApiError, toApiError } from '@/lib/apiClient';
import { cn } from '@/lib/cn';
import { formatBytes, formatClock, formatCount, formatPercent, pluralize } from '@/lib/format';
import { ENTITY_LABEL, ENTITY_TYPES, METHOD_LABEL, STAMP_LABEL } from '@/lib/labels';
import { clearToasts, dismissToast, toast } from '@/lib/toast';

describe('format', () => {
  it('formats byte sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(288)).toBe('288 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(10 * 1024 * 1024)).toBe('10 MB');
  });

  it('formats countdown clocks', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(61_000)).toBe('01:01');
    expect(formatClock(3_725_000)).toBe('1:02:05');
    expect(formatClock(-500)).toBe('00:00');
  });

  it('formats percentages, counts and plurals', () => {
    expect(formatPercent(0.944)).toBe('94%');
    expect(formatCount(100000)).toBe('100,000');
    expect(pluralize(1, 'row')).toBe('1 row');
    expect(pluralize(3, 'row')).toBe('3 rows');
    expect(pluralize(2, 'city', 'cities')).toBe('2 cities');
  });
});

describe('cn', () => {
  it('merges conflicting Tailwind classes and drops falsy values', () => {
    expect(cn('px-2 py-1', false, 'px-4')).toBe('py-1 px-4');
  });
});

describe('labels', () => {
  it('covers every entity type with a label and a stamp', () => {
    for (const type of ENTITY_TYPES) {
      expect(ENTITY_LABEL[type]).toBeTruthy();
      expect(STAMP_LABEL[type]).toBeTruthy();
    }
    expect(METHOD_LABEL.saes).toBe('S-AES');
    expect(METHOD_LABEL.vigenere).toBe('Vigenère');
  });
});

function axiosFailure(status: number, data: unknown): AxiosError {
  const response = { status, data } as AxiosResponse;
  return new AxiosError('failed', 'ERR_BAD_REQUEST', undefined, undefined, response);
}

describe('toApiError', () => {
  it('reads the backend error envelope', async () => {
    const error = await toApiError(
      axiosFailure(400, {
        error: { code: 'decryption_failed', message: 'Decryption failed.', request_id: 'abc12345' },
      }),
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('decryption_failed');
    expect(error.message).toBe('Decryption failed.');
    expect(error.requestId).toBe('abc12345');
    expect(isApiError(error, 'decryption_failed')).toBe(true);
    expect(isApiError(error, 'expired')).toBe(false);
  });

  it('reads an envelope delivered as a blob', async () => {
    const blob = new Blob([JSON.stringify({ error: { code: 'expired', message: 'Gone.' } })]);
    const error = await toApiError(axiosFailure(410, blob));
    expect(error.code).toBe('expired');
    expect(error.status).toBe(410);
  });

  it('explains an unreachable backend', async () => {
    const error = await toApiError(new AxiosError('Network Error', 'ERR_NETWORK'));
    expect(error.code).toBe('network_error');
    expect(error.message).toMatch(/npm run dev/);
  });

  it('falls back to a generic message', async () => {
    expect((await toApiError(axiosFailure(500, '<html>'))).message).toBe(
      'Something went wrong. Try again.',
    );
    expect((await toApiError(new Error('boom'))).code).toBe('unknown_error');
    const existing = new ApiError('x', 'y', 1, null);
    expect(await toApiError(existing)).toBe(existing);
  });
});

describe('toast store', () => {
  it('queues and dismisses messages', () => {
    clearToasts();
    toast.success('Copied');
    toast.error('Failed');
    toast.info('Heads up');
    clearToasts();
    dismissToast(999);
  });
});

describe('registerServiceWorker', () => {
  it('registers the worker after load in production only', async () => {
    const { registerServiceWorker } = await import('./serviceWorker');
    const register = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register } });
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
    expect(registerServiceWorker(false)).toBe(false);
    expect(registerServiceWorker(true)).toBe(true);
    window.dispatchEvent(new Event('load'));
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    Reflect.deleteProperty(navigator, 'serviceWorker');
    expect(registerServiceWorker(true)).toBe(false);
    Reflect.deleteProperty(window, 'isSecureContext');
  });
});
