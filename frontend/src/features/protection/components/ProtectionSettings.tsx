import { TriangleAlert } from 'lucide-react';

import { ErrorState } from '@/components/feedback/ErrorState';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Card } from '@/components/ui/Card';
import { RiskMeter, riskTextClass } from '@/components/ui/RiskMeter';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { SwitchField } from '@/components/ui/SwitchField';
import { TextField } from '@/components/ui/TextField';
import type { PolicyChoice, ProtectionOptionsState } from '@/features/workflow';
import type { ApiError } from '@/lib/apiClient';
import { LEVEL_LABEL } from '@/lib/labels';
import type { DetectedEntity, ProtectPreviewResponse, Risk } from '@/types/api';

import { PRESET_LABEL, PRESET_SUMMARY, type PresetId } from '../model/presets';
import { ProtectionRow } from './ProtectionRow';

export interface ProtectionSettingsProps {
  entities: DetectedEntity[];
  policy: Record<string, PolicyChoice>;
  options: ProtectionOptionsState;
  columns: string[];
  firstRow: string[];
  riskBefore: Risk;
  preview: ProtectPreviewResponse | undefined;
  error: ApiError | null;
  activePreset: PresetId | null;
  onChoice: (column: string, choice: PolicyChoice) => void;
  onPreset: (preset: PresetId) => void;
  onOptions: (options: Partial<ProtectionOptionsState>) => void;
}

const PRESETS: PresetId[] = ['recommended', 'maximum', 'analytics'];

function valueOf(columns: string[], row: string[] | undefined, column: string): string | undefined {
  const index = columns.indexOf(column);
  return index < 0 ? undefined : row?.[index];
}

export function ProtectionSettings({
  entities,
  policy,
  options,
  columns,
  firstRow,
  riskBefore,
  preview,
  error,
  activePreset,
  onChoice,
  onPreset,
  onOptions,
}: ProtectionSettingsProps) {
  const after = preview?.risk_after;
  return (
    <div className="flex flex-col gap-8">
      <section aria-label="Presets" className="flex flex-col gap-2">
        <SegmentedControl
          label="Preset"
          value={activePreset ?? ('' as PresetId)}
          options={PRESETS.map((id) => ({ value: id, label: PRESET_LABEL[id] }))}
          onValueChange={onPreset}
        />
        <p className="text-sm text-muted">
          {activePreset
            ? PRESET_SUMMARY[activePreset]
            : 'Custom choices. Pick a preset to start over.'}
        </p>
      </section>

      <Card tone="sunken" className="flex flex-col gap-4 p-5">
        <SwitchField
          label="Salted hashes"
          description="Each job gets its own random salt, so hashes cannot be matched against other files."
          checked={options.saltedHash}
          onCheckedChange={(saltedHash) => {
            onOptions({ saltedHash });
          }}
        />
        {!options.saltedHash && (
          <p role="alert" className="flex items-start gap-2 text-sm font-medium text-caution">
            <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />
            Unsalted hashes are identical in every file. Anyone holding another copy of the same
            emails can match them. The audit report records this choice.
          </p>
        )}
        <TextField
          label="Default replacement text"
          value={options.redactionText}
          maxLength={40}
          hint="Used by every column set to Redact unless it has its own text."
          className="max-w-64"
          onChange={(event) => {
            onOptions({ redactionText: event.target.value });
          }}
        />
      </Card>

      <section aria-label="Protection by column">
        <h3 className="text-lg">Protection by column</h3>
        <ul className="divide-y divide-line">
          {entities.map((entity) => {
            const choice = policy[entity.column];
            if (!choice) return null;
            return (
              <ProtectionRow
                key={entity.column}
                entity={entity}
                choice={choice}
                before={valueOf(columns, firstRow, entity.column)}
                after={valueOf(preview?.columns ?? [], preview?.rows[0], entity.column)}
                onChange={(next) => {
                  onChoice(entity.column, next);
                }}
              />
            );
          })}
        </ul>
      </section>

      {error && (
        <ErrorState
          title="The preview could not be updated"
          message={error.message}
          requestId={error.requestId}
        />
      )}

      <Card raised className="flex flex-col gap-3 p-6">
        <h3 className="text-lg">Projected risk after protection</h3>
        <div className="flex flex-wrap items-end gap-3">
          <p
            className={`text-6xl leading-none font-extrabold ${riskTextClass(after?.level ?? riskBefore.level)}`}
          >
            <AnimatedNumber value={after?.score ?? riskBefore.score} />
            <span className="sr-only"> out of 100</span>
          </p>
          <p className="pb-1 font-semibold">{LEVEL_LABEL[after?.level ?? riskBefore.level]} risk</p>
        </div>
        <RiskMeter
          score={after?.score ?? riskBefore.score}
          previous={riskBefore.score}
          previousLabel="Before"
          scoreLabel="After"
        />
      </Card>
    </div>
  );
}
