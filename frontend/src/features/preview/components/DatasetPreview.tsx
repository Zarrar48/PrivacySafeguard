import { Info } from 'lucide-react';

import { ErrorState } from '@/components/feedback/ErrorState';
import { Chip } from '@/components/ui/Chip';
import { DataTable } from '@/components/ui/DataTable';
import { Popover } from '@/components/ui/Popover';
import { SelectField } from '@/components/ui/SelectField';
import { formatBytes, formatCount, pluralize } from '@/lib/format';
import type { ApiError } from '@/lib/apiClient';
import type { ColumnProfile, FileSummary } from '@/types/api';

export interface DatasetPreviewProps {
  file: FileSummary;
  onSheetChange: (sheet: string) => void;
  sheetPending?: boolean;
  sheetError?: ApiError | null;
}

function ColumnHeader({ profile, name }: { profile: ColumnProfile | undefined; name: string }) {
  if (!profile) return <span className="font-semibold">{name}</span>;
  return (
    <>
      <span className="flex items-center gap-1">
        <span className="truncate font-semibold">{name}</span>
        <Popover
          trigger={
            <button
              type="button"
              aria-label={`Statistics for ${name}`}
              className="grid size-6 shrink-0 place-items-center rounded-sm text-muted hover:bg-surface"
            >
              <Info aria-hidden className="size-3.5" strokeWidth={1.75} />
            </button>
          }
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-muted">Type</dt>
            <dd className="font-semibold">{profile.dtype}</dd>
            <dt className="text-muted">Missing</dt>
            <dd className="font-semibold tabular">{formatCount(profile.missing)}</dd>
            <dt className="text-muted">Unique</dt>
            <dd className="font-semibold tabular">{formatCount(profile.unique)}</dd>
          </dl>
        </Popover>
      </span>
      <Chip className="w-fit px-2 py-0 text-[11px]">{profile.dtype}</Chip>
    </>
  );
}

export function DatasetPreview({
  file,
  onSheetChange,
  sheetPending,
  sheetError,
}: DatasetPreviewProps) {
  const profiles = new Map(file.columns.map((column) => [column.name, column]));
  const showSheets = file.format !== 'csv' && file.sheets.length > 0;

  return (
    <div className="flex flex-col gap-4">
      <dl className="flex flex-wrap gap-x-8 gap-y-2">
        <div>
          <dt className="text-sm text-muted">File</dt>
          <dd className="font-semibold">{file.filename}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Size</dt>
          <dd className="font-semibold">{formatBytes(file.size_bytes)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Rows</dt>
          <dd className="font-semibold tabular">{formatCount(file.row_count)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Columns</dt>
          <dd className="font-semibold tabular">{formatCount(file.column_count)}</dd>
        </div>
      </dl>
      {showSheets && (
        <div className="max-w-sm">
          <SelectField
            label="Sheet"
            value={file.selected_sheet ?? file.sheets[0]?.name ?? ''}
            disabled={sheetPending}
            onValueChange={onSheetChange}
            options={file.sheets.map((sheet) => ({
              value: sheet.name,
              label: `${sheet.name} (${pluralize(sheet.row_count, 'row')})`,
            }))}
          />
        </div>
      )}
      {sheetError && (
        <ErrorState
          title="That sheet could not be opened"
          message={sheetError.message}
          requestId={sheetError.requestId}
        />
      )}
      <DataTable
        label={`Preview of ${file.filename}`}
        columns={file.preview.columns}
        rows={file.preview.rows}
        renderHeader={(name) => <ColumnHeader name={name} profile={profiles.get(name)} />}
      />
      <p className="text-sm text-muted">
        Showing the first {pluralize(file.preview.rows.length, 'row')} of{' '}
        {formatCount(file.row_count)}.
      </p>
    </div>
  );
}
