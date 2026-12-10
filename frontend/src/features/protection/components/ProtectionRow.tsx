import { Binary, CaseSensitive, Eye, Grid3x3, KeyRound, Lock, TriangleAlert } from 'lucide-react';

import { RedactionWipe } from '@/components/brand/RedactionBar';
import { Chip } from '@/components/ui/Chip';
import { SegmentedControl, type SegmentOption } from '@/components/ui/SegmentedControl';
import { Stamp } from '@/components/ui/Stamp';
import type { PolicyChoice } from '@/features/workflow';
import {
  CATEGORY_LABEL,
  ENTITY_LABEL,
  METHOD_LABEL,
  METHOD_SUMMARY,
  STAMP_LABEL,
  TEACHING_WARNING,
} from '@/lib/labels';
import type { DetectedEntity, ProtectionMethod } from '@/types/api';

const ICON = 'size-4';
const ICONS: Record<ProtectionMethod, React.ReactNode> = {
  none: <Eye aria-hidden className={ICON} strokeWidth={1.75} />,
  fernet: <Lock aria-hidden className={ICON} strokeWidth={1.75} />,
  rsa: <KeyRound aria-hidden className={ICON} strokeWidth={1.75} />,
  saes: <Binary aria-hidden className={ICON} strokeWidth={1.75} />,
  vigenere: <Grid3x3 aria-hidden className={ICON} strokeWidth={1.75} />,
  monoalphabetic: <CaseSensitive aria-hidden className={ICON} strokeWidth={1.75} />,
};
const ORDER: ProtectionMethod[] = ['none', 'fernet', 'rsa', 'saes', 'vigenere', 'monoalphabetic'];

export interface ProtectionRowProps {
  entity: DetectedEntity;
  choice: PolicyChoice;
  before?: string;
  after?: string;
  onChange: (choice: PolicyChoice) => void;
}

export function ProtectionRow({ entity, choice, before, after, onChange }: ProtectionRowProps) {
  const options: SegmentOption<ProtectionMethod>[] = ORDER.map((method) => ({
    value: method,
    label: METHOD_LABEL[method],
    icon: ICONS[method],
  }));
  const warning = TEACHING_WARNING[choice.method];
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
          <Stamp key={choice.method} label="ENCRYPTED" tone="success" tilt={2} />
        )}
      </div>
      <SegmentedControl
        label={`Cipher for ${entity.column}`}
        value={choice.method}
        options={options}
        onValueChange={(method) => {
          onChange({ method });
        }}
      />
      <p className="text-sm text-muted">{METHOD_SUMMARY[choice.method]}</p>
      {warning && (
        <p className="flex items-start gap-2 text-sm font-medium text-caution">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
          {warning}
        </p>
      )}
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
