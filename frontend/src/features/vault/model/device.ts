import { ApiError } from '@/lib/apiClient';
import { isHosted } from '@/lib/hosting';

export type DevicePlatform = 'windows' | 'android' | 'ios' | 'mac' | 'chromeos' | 'linux' | 'other';

export interface DeviceLock {
  name: string;
  how: string;
}

export const DEVICE_LOCK: Record<DevicePlatform, DeviceLock> = {
  windows: { name: 'Windows Hello', how: 'your Windows Hello PIN, face or fingerprint' },
  android: { name: 'screen lock', how: 'your fingerprint, PIN, pattern or password' },
  ios: { name: 'Face ID or Touch ID', how: 'Face ID, Touch ID or your passcode' },
  mac: { name: 'Touch ID', how: 'Touch ID or your Mac password' },
  chromeos: { name: 'screen lock', how: 'your Chromebook PIN, password or fingerprint' },
  linux: { name: 'device lock', how: 'the lock your browser offers on this computer' },
  other: { name: 'device lock', how: "this device's PIN, fingerprint or password" },
};

export interface DeviceSupport {
  webauthn: boolean;
  platform: boolean;
}

export function detectPlatform(userAgent: string, touchPoints = 0): DevicePlatform {
  if (/Windows/i.test(userAgent)) return 'windows';
  if (/Android/i.test(userAgent)) return 'android';
  if (/iPhone|iPad|iPod/i.test(userAgent)) return 'ios';
  if (/CrOS/i.test(userAgent)) return 'chromeos';
  if (/Macintosh|Mac OS X/i.test(userAgent)) return touchPoints > 1 ? 'ios' : 'mac';
  if (/Linux/i.test(userAgent)) return 'linux';
  return 'other';
}

export function currentLock(): DeviceLock {
  return DEVICE_LOCK[detectPlatform(navigator.userAgent, navigator.maxTouchPoints)];
}

export async function deviceSupport(): Promise<DeviceSupport> {
  if (typeof PublicKeyCredential === 'undefined' || !('credentials' in navigator)) {
    return { webauthn: false, platform: false };
  }
  try {
    const platform = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    return { webauthn: true, platform };
  } catch {
    return { webauthn: true, platform: false };
  }
}

// Passkeys belong to the name localhost, so an IP address cannot use them.
export function localhostUrl(location: Pick<Location, 'hostname' | 'href'>): string | null {
  if (location.hostname !== '127.0.0.1' && location.hostname !== '[::1]') return null;
  const url = new URL(location.href);
  url.hostname = 'localhost';
  return url.toString();
}

const CEREMONY_MESSAGE: Record<string, string> = {
  NotAllowedError: 'The device check was cancelled or timed out. Try again.',
  InvalidStateError: 'This device is already set up. Use it to unlock.',
  SecurityError: 'This page must be opened on localhost to use the device lock.',
  NotSupportedError: 'This browser cannot use a device lock here. Use a password instead.',
  AbortError: 'The device check was cancelled. Try again.',
};

export function ceremonyError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  const hostedSecurity = name === 'SecurityError' && isHosted();
  const message = hostedSecurity
    ? 'This browser blocked the device lock on this page. Use a password instead.'
    : (CEREMONY_MESSAGE[name] ?? 'The device check did not finish. Try again.');
  return new ApiError('device_check_failed', message, 0, null);
}
