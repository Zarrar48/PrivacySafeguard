import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef, type ReactNode } from 'react';

import { cn } from '@/lib/cn';

export interface DataTableProps {
  label: string;
  columns: string[];
  rows: string[][];
  height?: number;
  columnWidth?: number;
  renderHeader?: (column: string, index: number) => ReactNode;
  highlight?: (column: string) => boolean;
  className?: string;
}

const ROW_HEIGHT = 38;
const HEADER_HEIGHT = 64;
const FIRST_COLUMN_WIDTH = 168;

export function DataTable({
  label,
  columns,
  rows,
  height = 360,
  columnWidth = 176,
  renderHeader,
  highlight,
  className,
}: DataTableProps) {
  const scroller = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
    initialRect: { width: 1000, height },
  });
  const widthOf = (index: number): number => (index === 0 ? FIRST_COLUMN_WIDTH : columnWidth);
  const totalWidth = columns.reduce((sum, _, index) => sum + widthOf(index), 0);

  return (
    <div
      ref={scroller}
      role="table"
      aria-label={label}
      aria-rowcount={rows.length + 1}
      aria-colcount={columns.length}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      className={cn(
        'rule relative overflow-auto rounded-md border-ink bg-surface font-mono text-sm',
        className,
      )}
      style={{ maxHeight: height }}
    >
      <div role="rowgroup" className="sticky top-0 z-20 bg-sunken" style={{ width: totalWidth }}>
        <div role="row" aria-rowindex={1} className="flex" style={{ height: HEADER_HEIGHT }}>
          {columns.map((column, index) => (
            <div
              key={column}
              role="columnheader"
              aria-colindex={index + 1}
              className={cn(
                'rule flex flex-col justify-center gap-1 border-t-0 border-l-0 border-line px-3 font-sans',
                index === 0 && 'sticky left-0 z-10 bg-sunken',
                highlight?.(column) && 'bg-surface',
              )}
              style={{ width: widthOf(index), minWidth: widthOf(index) }}
            >
              {renderHeader ? (
                renderHeader(column, index)
              ) : (
                <span className="font-semibold">{column}</span>
              )}
            </div>
          ))}
        </div>
      </div>
      <div
        role="rowgroup"
        className="relative"
        style={{ height: virtualizer.getTotalSize(), width: totalWidth }}
      >
        {virtualizer.getVirtualItems().map((item) => (
          <div
            key={item.key}
            role="row"
            aria-rowindex={item.index + 2}
            className="absolute left-0 flex"
            style={{ top: item.start, height: ROW_HEIGHT, width: totalWidth }}
          >
            {(rows[item.index] ?? []).map((cell, index) => (
              <div
                key={columns[index] ?? index}
                role="cell"
                aria-colindex={index + 1}
                title={cell.length > 18 ? cell : undefined}
                className={cn(
                  'rule flex items-center truncate border-t-0 border-l-0 border-line bg-surface px-3',
                  index === 0 && 'sticky left-0 z-10',
                )}
                style={{ width: widthOf(index), minWidth: widthOf(index) }}
              >
                <span className="truncate">{cell}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
