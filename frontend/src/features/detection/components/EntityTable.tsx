import { EyeOff, ScanSearch, Undo2 } from 'lucide-react';
import { useState } from 'react';

import { EmptyState } from '@/components/feedback/EmptyState';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { SelectField } from '@/components/ui/SelectField';
import { Stamp } from '@/components/ui/Stamp';
import { useCompactLayout } from '@/hooks/useMediaQuery';
import { formatCount, formatPercent } from '@/lib/format';
import { CATEGORY_LABEL, ENTITY_LABEL, ENTITY_TYPES, STAMP_LABEL } from '@/lib/labels';
import type { Category, DetectedEntity, EntityType } from '@/types/api';

type Filter = 'all' | Category;
export type OverrideChange = EntityType | null | undefined;

export interface EntityTableProps {
  columns: string[];
  entities: DetectedEntity[];
  overrides: Record<string, EntityType | null>;
  disabled?: boolean;
  onOverride: (column: string, entity: OverrideChange) => void;
}

const ENTITY_OPTIONS = ENTITY_TYPES.filter((type) => type !== 'PHONE_NUMBER').map((type) => ({
  value: type,
  label: ENTITY_LABEL[type],
}));

function ConfidenceBar({ value }: { value: number }) {
  return (
    <div
      className="flex items-center gap-2"
      role="img"
      aria-label={`${formatPercent(value)} confidence`}
    >
      <div className="rule h-2.5 w-20 overflow-hidden rounded-full border-ink bg-sunken">
        <div className="h-full bg-brand" style={{ width: formatPercent(value) }} />
      </div>
      <span className="text-sm font-semibold tabular">{formatPercent(value)}</span>
    </div>
  );
}

interface EntityProps {
  entity: DetectedEntity;
  disabled?: boolean;
  onOverride: EntityTableProps['onOverride'];
}

function ChangeControls({ entity, disabled, onOverride }: EntityProps) {
  return (
    <>
      <SelectField
        hideLabel
        label={`Entity type for ${entity.column}`}
        value={entity.entity_type === 'PHONE_NUMBER' ? 'PK_PHONE' : entity.entity_type}
        disabled={disabled}
        options={ENTITY_OPTIONS}
        onValueChange={(next) => {
          onOverride(entity.column, next as EntityType);
        }}
        className="flex-1"
      />
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled}
        aria-label={`Mark ${entity.column} as not sensitive`}
        icon={<EyeOff aria-hidden className="size-4" strokeWidth={1.75} />}
        onClick={() => {
          onOverride(entity.column, null);
        }}
      >
        Not sensitive
      </Button>
    </>
  );
}

function stampTone(entity: DetectedEntity): 'danger' | 'brand' {
  return entity.category === 'critical_identifier' ? 'danger' : 'brand';
}

function DetectedCard({ entity, disabled, onOverride }: EntityProps) {
  return (
    <li className="rule flex flex-col gap-4 rounded-md border-ink bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-1 font-mono text-base font-semibold break-all">{entity.column}</h3>
        <Stamp label={STAMP_LABEL[entity.entity_type]} tone={stampTone(entity)} />
        <Chip>{CATEGORY_LABEL[entity.category]}</Chip>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2 text-sm">
        <dt className="text-muted">Confidence</dt>
        <dd>
          <ConfidenceBar value={entity.confidence} />
        </dd>
        <dt className="text-muted">Cells</dt>
        <dd className="font-semibold tabular">{formatCount(entity.occurrence_count)}</dd>
        <dt className="text-muted">Sample</dt>
        <dd className="font-mono break-all">{entity.masked_sample}</dd>
      </dl>
      <div className="flex flex-col gap-2">
        <ChangeControls entity={entity} disabled={disabled} onOverride={onOverride} />
      </div>
    </li>
  );
}

function DetectedRow({ entity, disabled, onOverride }: EntityProps) {
  const tone = stampTone(entity);
  return (
    <tr className="align-middle">
      <th
        scope="row"
        className="sticky left-0 bg-surface px-3 py-3 text-left font-mono text-sm font-semibold"
      >
        {entity.column}
      </th>
      <td className="px-3 py-3">
        <Stamp label={STAMP_LABEL[entity.entity_type]} tone={tone} />
      </td>
      <td className="px-3 py-3">
        <Chip>{CATEGORY_LABEL[entity.category]}</Chip>
      </td>
      <td className="px-3 py-3">
        <ConfidenceBar value={entity.confidence} />
      </td>
      <td className="px-3 py-3 text-right tabular">{formatCount(entity.occurrence_count)}</td>
      <td className="px-3 py-3 font-mono text-sm">{entity.masked_sample}</td>
      <td className="px-3 py-3">
        <div className="flex min-w-56 flex-col items-stretch gap-2">
          <ChangeControls entity={entity} disabled={disabled} onOverride={onOverride} />
        </div>
      </td>
    </tr>
  );
}

function OtherColumns({
  names,
  overrides,
  disabled,
  onOverride,
}: {
  names: string[];
  overrides: EntityTableProps['overrides'];
  disabled?: boolean;
  onOverride: EntityTableProps['onOverride'];
}) {
  if (names.length === 0) return null;
  return (
    <section aria-label="Columns without detected data" className="flex flex-col gap-3">
      <h3 className="text-lg">Columns without detected data</h3>
      <ul className="flex flex-col divide-y divide-line">
        {names.map((name) => (
          <li key={name} className="flex flex-wrap items-end justify-between gap-3 py-3">
            <div className="flex flex-col gap-1">
              <span className="font-mono text-sm font-semibold">{name}</span>
              {overrides[name] === null ? (
                <Chip icon={<EyeOff aria-hidden className="size-3.5" strokeWidth={1.75} />}>
                  Marked not sensitive
                </Chip>
              ) : (
                <span className="text-sm text-muted">Nothing sensitive found</span>
              )}
            </div>
            <div className="flex w-full items-end gap-2 sm:w-auto sm:min-w-72">
              <SelectField
                hideLabel
                label={`Treat ${name} as`}
                value=""
                placeholder="Treat as sensitive…"
                disabled={disabled}
                options={ENTITY_OPTIONS}
                onValueChange={(next) => {
                  onOverride(name, next as EntityType);
                }}
                className="flex-1"
              />
              {overrides[name] === null && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  icon={<Undo2 aria-hidden className="size-4" strokeWidth={1.75} />}
                  onClick={() => {
                    onOverride(name, undefined);
                  }}
                >
                  Detect again
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function EntityTable({
  columns,
  entities,
  overrides,
  disabled,
  onOverride,
}: EntityTableProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const compact = useCompactLayout();
  const detected = new Set(entities.map((entity) => entity.column));
  const visible = entities.filter((entity) => filter === 'all' || entity.category === filter);
  const others = columns.filter((name) => !detected.has(name));
  const categories = Object.keys(CATEGORY_LABEL) as Category[];

  return (
    <div className="flex flex-col gap-6">
      {entities.length === 0 ? (
        <EmptyState
          title="No sensitive columns found"
          description="Nothing in this file looks like personal data. If a column should be protected anyway, choose a type for it below."
        />
      ) : (
        <>
          <SegmentedControl
            label="Filter by category"
            value={filter}
            onValueChange={setFilter}
            options={[
              { value: 'all', label: `All (${String(entities.length)})` },
              ...categories.map((category) => ({
                value: category,
                label: `${CATEGORY_LABEL[category]} (${String(entities.filter((e) => e.category === category).length)})`,
              })),
            ]}
          />
          {compact ? (
            <ul
              aria-label="Detected sensitive columns"
              className="grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              {visible.map((entity) => (
                <DetectedCard
                  key={entity.column}
                  entity={entity}
                  disabled={disabled}
                  onOverride={onOverride}
                />
              ))}
            </ul>
          ) : (
            <div className="rule relative overflow-x-auto rounded-md border-ink bg-surface">
              <table className="w-full min-w-[52rem] border-collapse text-left">
                <caption className="sr-only">Detected sensitive columns</caption>
                <thead className="bg-sunken text-sm">
                  <tr>
                    {[
                      'Column',
                      'Detected',
                      'Category',
                      'Confidence',
                      'Cells',
                      'Sample',
                      'Change',
                    ].map((heading, index) => (
                      <th
                        key={heading}
                        scope="col"
                        className={`px-3 py-2 font-semibold ${index === 4 ? 'text-right' : ''}`}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {visible.map((entity) => (
                    <DetectedRow
                      key={entity.column}
                      entity={entity}
                      disabled={disabled}
                      onOverride={onOverride}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {visible.length === 0 && (
            <p className="flex items-center gap-2 text-muted">
              <ScanSearch aria-hidden className="size-4" strokeWidth={1.75} />
              No detected columns in this category.
            </p>
          )}
        </>
      )}
      <OtherColumns
        names={others}
        overrides={overrides}
        disabled={disabled}
        onOverride={onOverride}
      />
    </div>
  );
}
