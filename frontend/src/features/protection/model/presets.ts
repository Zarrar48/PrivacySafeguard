import type { PolicyChoice } from '@/features/workflow';
import type { DetectedEntity, EntityType, PolicyItem, ProtectionMethod } from '@/types/api';

export type PresetId = 'recommended' | 'maximum' | 'analytics';

export const PRESET_LABEL: Record<PresetId, string> = {
  recommended: 'Recommended',
  maximum: 'Maximum privacy',
  analytics: 'Analytics friendly',
};

export const PRESET_SUMMARY: Record<PresetId, string> = {
  recommended: 'Mask IDs and phones, pseudonymize names, hash emails and generalize the rest.',
  maximum: 'Redact every identifier and sensitive value. Keep only generalized ranges.',
  analytics: 'Keep counts and trends: consistent IDs for emails and finer age and salary ranges.',
};

export const GENERALIZABLE: ReadonlySet<EntityType> = new Set<EntityType>([
  'AGE',
  'SALARY',
  'CITY',
  'DATE_OF_BIRTH',
  'DATE_TIME',
]);

function fromSuggestion(suggested: PolicyItem[]): Record<string, PolicyChoice> {
  return Object.fromEntries(
    suggested.map((item) => [item.column, { method: item.method, params: { ...item.params } }]),
  );
}

function choice(method: ProtectionMethod, params: Record<string, string> = {}): PolicyChoice {
  return { method, params };
}

export function buildPreset(
  id: PresetId,
  entities: DetectedEntity[],
  suggested: PolicyItem[],
): Record<string, PolicyChoice> {
  const base = fromSuggestion(suggested);
  if (id === 'recommended') return base;
  for (const entity of entities) {
    if (id === 'maximum') {
      const quasi = entity.category === 'quasi_identifier';
      base[entity.column] =
        quasi && GENERALIZABLE.has(entity.entity_type) ? choice('generalize') : choice('redact');
    } else if (entity.entity_type === 'EMAIL_ADDRESS') {
      base[entity.column] = choice('pseudonymize');
    } else if (entity.entity_type === 'AGE') {
      base[entity.column] = choice('generalize', { band_size: '5' });
    } else if (entity.entity_type === 'SALARY') {
      base[entity.column] = choice('generalize', { band_size: '10000' });
    }
  }
  return base;
}
