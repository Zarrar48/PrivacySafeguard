import type { PolicyChoice } from '@/features/workflow';
import type { CipherMethod, PolicyItem } from '@/types/api';

export type PresetId = CipherMethod;

export const PRESET_IDS: PresetId[] = ['fernet', 'rsa', 'saes', 'vigenere', 'monoalphabetic'];

export const PRESET_LABEL: Record<PresetId, string> = {
  fernet: 'Fernet',
  rsa: 'RSA',
  saes: 'S-AES',
  vigenere: 'Vigenère',
  monoalphabetic: 'Monoalphabetic',
};

export const PRESET_SUMMARY: Record<PresetId, string> = {
  fernet: 'Recommended. Every sensitive column gets authenticated AES encryption.',
  rsa: 'Every sensitive column is encrypted with an RSA-2048 public key.',
  saes: 'Every sensitive column uses Simplified AES. Good for learning, not for real data.',
  vigenere:
    'Every sensitive column uses the Vigenère cipher. Good for learning, not for real data.',
  monoalphabetic:
    'Every sensitive column uses a substitution alphabet. Good for learning, not for real data.',
};

export function buildPreset(id: PresetId, suggested: PolicyItem[]): Record<string, PolicyChoice> {
  return Object.fromEntries(
    suggested.map((item) => [item.column, { method: item.method === 'none' ? 'none' : id }]),
  );
}
