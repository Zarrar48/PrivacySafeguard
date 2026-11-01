import { Eraser, Eye, EyeOff, Hash, Layers, VenetianMask } from 'lucide-react';
import { useState } from 'react';

import { RedactionWipe } from '@/components/brand/RedactionBar';
import { Chip } from '@/components/ui/Chip';
import { SegmentedControl, type SegmentOption } from '@/components/ui/SegmentedControl';
import { Stamp } from '@/components/ui/Stamp';
import { TextField } from '@/components/ui/TextField';
import type { PolicyChoice } from '@/features/workflow';
import {
  CATEGORY_LABEL,
  ENTITY_LABEL,
  METHOD_LABEL,
  METHOD_SUMMARY,
  STAMP_LABEL,
} from '@/lib/labels';
import type { DetectedEntity, ProtectionMethod } from '@/types/api';

import { GENERALIZABLE } from '../model/presets';

const ICON = 'size-4';
const ICONS: Record<ProtectionMethod, React.ReactNode> = {
  none: <Eye aria-hidden className={ICON} strokeWidth={1.75} />,
  mask: <EyeOff aria-hidden className={ICON} strokeWidth={1.75} />,
  redact: <Eraser aria-hidden className={ICON} strokeWidth={1.75} />,
  pseudonymize: <VenetianMask aria-hidden className={ICON} strokeWidth={1.75} />,
  hash: <Hash aria-hidden className={ICON} strokeWidth={1.75} />,
  generalize: <Layers aria-hidden className={ICON} strokeWidth={1.75} />,
};
const ORDER: ProtectionMethod[] = ['none', 'mask', 'redact', 'pseudonymize', 'hash', 'generalize'];
const BAND_PATTERN = /^[1-9]\d{0,5}$/;
const BAND_ENTITIES = new Set(['AGE', 'SALARY']);

export interface ProtectionRowProps {
  entity: DetectedEntity;
  choice: PolicyChoice;
  before?: string;
  after?: string;
  onChange: (choice: PolicyChoice) => void;
}

function withParam(choice: PolicyChoice, key: string, value: string): PolicyChoice {
  const params = { ...choice.params };
  if (value) params[key] = value;
  else delete params[key];
  return { ...choice, params };
}

function Parameters({
  entity,
  choice,
  onChange,
}: Pick<ProtectionRowProps, 'entity' | 'choice' | 'onChange'>) {
  const [band, setBand] = useState(choice.params.band_size ?? '');
  const [text, setText] = useState(choice.params.text ?? '');
  const bandInvalid = band !== '' && !BAND_PATTERN.test(band);

  if (choice.method === 'generalize' && BAND_ENTITIES.has(entity.entity_type)) {
    return (
      <TextField
        label="Band size"
        inputMode="numeric"
        value={band}
        placeholder={entity.entity_type === 'AGE' ? 'Default bands' : '25000'}
        hint={
          entity.entity_type === 'AGE'
            ? 'Years per range, for example 10.'
            : 'Amount per range, for example 10000.'
        }
        error={bandInvalid ? 'Enter a whole number from 1 to 999999.' : undefined}
        className="max-w-48"
        onChange={(event) => {
          const next = event.target.value.trim();
          setBand(next);
          if (next === '' || BAND_PATTERN.test(next))
            onChange(withParam(choice, 'band_size', next));
        }}
      />
    );
  }
  if (choice.method === 'redact') {
    return (
      <TextField
        label="Replacement text"
        value={text}
        maxLength={40}
        placeholder="Use the default"
        className="max-w-64"
        onChange={(event) => {
          setText(event.target.value);
          onChange(withParam(choice, 'text', event.target.value));
        }}
      />
    );
  }
  return null;
}

export function ProtectionRow({ entity, choice, before, after, onChange }: ProtectionRowProps) {
  const generalizable = GENERALIZABLE.has(entity.entity_type);
  const options: SegmentOption<ProtectionMethod>[] = ORDER.map((method) => ({
    value: method,
    label: METHOD_LABEL[method],
    icon: ICONS[method],
    disabled: method === 'generalize' && !generalizable,
  }));
  return (
    <li className="flex flex-col gap-3 py-5">
      <div className="flex flex-wrap items-center gap-3">
        <Stamp
          label={STAMP_LABEL[entity.entity_type]}
          tone={entity.category === 'critical_identifier' ? 'danger' : 'brand'}
        />
        <span className="font-mono font-semibold">{entity.column}</span>
        <span className="text-sm text-muted">{ENTITY_LABEL[entity.entity_type]}</span>
        <Chip>{CATEGORY_LABEL[entity.category]}</Chip>
        {choice.method !== 'none' && (
          <Stamp key={choice.method} label="PROTECTED" tone="success" tilt={2} />
        )}
      </div>
      <SegmentedControl
        label={`Protection for ${entity.column}`}
        value={choice.method}
        options={options}
        onValueChange={(method) => {
          onChange({ method, params: {} });
        }}
      />
      <p className="text-sm text-muted">
        {METHOD_SUMMARY[choice.method]}
        {!generalizable && ' Generalizing is not available for this type.'}
      </p>
      <Parameters key={choice.method} entity={entity} choice={choice} onChange={onChange} />
      <dl className="grid max-w-2xl grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted">Before</dt>
        <dd className="truncate font-mono">{before ?? ''}</dd>
        <dt className="text-muted">After</dt>
        <dd className="truncate font-mono font-semibold">
          {after !== undefined ? <RedactionWipe value={after} /> : 'Updating…'}
        </dd>
      </dl>
    </li>
  );
}
