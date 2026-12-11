import { fromBase64Url, toBase64Url } from './webauthn';

export const PASSWORD_ITERATIONS = 600_000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const RSA: RsaHashedImportParams = { name: 'RSA-OAEP', hash: 'SHA-256' };
const AES: AesKeyAlgorithm = { name: 'AES-GCM', length: 256 };
const USES: KeyUsage[] = ['encrypt', 'decrypt'];

export interface Sealed {
  iv: string;
  data: string;
}

export function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

export function randomText(length: number): string {
  return toBase64Url(randomBytes(length).buffer);
}

export function textBytes(text: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(text);
}

export function bytesText(data: ArrayBuffer): string {
  return decoder.decode(data);
}

// --- AES-GCM ---
export async function seal(key: CryptoKey, plain: BufferSource): Promise<Sealed> {
  const iv = randomBytes(12);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
  return { iv: toBase64Url(iv.buffer), data: toBase64Url(data) };
}

export async function unseal(key: CryptoKey, sealed: Sealed): Promise<ArrayBuffer> {
  const iv = fromBase64Url(sealed.iv);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, fromBase64Url(sealed.data));
}

export async function rawKey(raw: BufferSource): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw, AES, false, USES);
}

export async function passwordKey(
  password: string,
  salt: string,
  iterations: number,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', textBytes(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  const params = { name: 'PBKDF2', hash: 'SHA-256', salt: fromBase64Url(salt), iterations };
  return crypto.subtle.deriveKey(params, base, AES, false, USES);
}

export async function secretKey(secret: BufferSource, info: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  const params = { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: textBytes(info) };
  return crypto.subtle.deriveKey(params, base, AES, false, USES);
}

// --- RSA-OAEP ---
export async function newKeyPair(): Promise<{ publicKey: JsonWebKey; privateKey: ArrayBuffer }> {
  const pair = await crypto.subtle.generateKey(
    { ...RSA, modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ['wrapKey', 'unwrapKey'],
  );
  return {
    publicKey: await crypto.subtle.exportKey('jwk', pair.publicKey),
    privateKey: await crypto.subtle.exportKey('pkcs8', pair.privateKey),
  };
}

export async function importPrivateKey(pkcs8: ArrayBuffer): Promise<CryptoKey> {
  return crypto.subtle.importKey('pkcs8', pkcs8, RSA, false, ['unwrapKey']);
}

// Each entry gets its own AES key, wrapped so only the private key opens it.
export async function sealForKey(
  publicKey: JsonWebKey,
  plain: BufferSource,
): Promise<{ wrappedKey: string; sealed: Sealed }> {
  const wrapping = await crypto.subtle.importKey('jwk', publicKey, RSA, false, ['wrapKey']);
  const entryKey = await crypto.subtle.generateKey(AES, true, USES);
  const wrapped = await crypto.subtle.wrapKey('raw', entryKey, wrapping, RSA);
  return { wrappedKey: toBase64Url(wrapped), sealed: await seal(entryKey, plain) };
}

export async function unsealWithKey(
  privateKey: CryptoKey,
  wrappedKey: string,
  sealed: Sealed,
): Promise<ArrayBuffer> {
  const entryKey = await crypto.subtle.unwrapKey(
    'raw',
    fromBase64Url(wrappedKey),
    privateKey,
    RSA,
    AES,
    false,
    ['decrypt'],
  );
  return unseal(entryKey, sealed);
}
