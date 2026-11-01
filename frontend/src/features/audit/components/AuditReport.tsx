import { Copy } from 'lucide-react';

import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Stamp } from '@/components/ui/Stamp';
import { useCopy } from '@/hooks/useCopy';
import { formatCount, formatDateTime, formatPercent } from '@/lib/format';
import { ENTITY_LABEL, LEVEL_LABEL, METHOD_LABEL, STAMP_LABEL } from '@/lib/labels';
import type { AuditReportData } from '@/types/api';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h3 className="text-lg">{title}</h3>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}

export function AuditReport({ report }: { report: AuditReportData }) {
  const { copied, copy } = useCopy();
  const { source, risk, encryption, controls } = report;
  return (
    <div className="flex flex-col gap-8">
      <Section title="Source">
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          <Fact label="File">{source.filename}</Fact>
          <Fact label="Format">{source.format}</Fact>
          {source.sheet && <Fact label="Sheet">{source.sheet}</Fact>}
          <Fact label="Rows">{formatCount(source.rows)}</Fact>
          <Fact label="Columns">{formatCount(source.columns)}</Fact>
          <Fact label="Created">{formatDateTime(report.created_at)}</Fact>
        </dl>
        <p>
          Risk before: <strong>{risk.before.score}</strong> ({LEVEL_LABEL[risk.before.level]}). Risk
          after: <strong>{risk.after.score}</strong> ({LEVEL_LABEL[risk.after.level]}).
        </p>
      </Section>

      <Section title="Detected columns">
        {report.detection.length === 0 ? (
          <p className="text-muted">No sensitive columns were detected.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {report.detection.map((item) => (
              <li key={item.column} className="flex flex-wrap items-center gap-3 py-2">
                <Stamp
                  label={STAMP_LABEL[item.entity_type]}
                  tone={item.category === 'critical_identifier' ? 'danger' : 'brand'}
                />
                <span className="font-mono font-semibold">{item.column}</span>
                <span className="text-sm text-muted">{ENTITY_LABEL[item.entity_type]}</span>
                <span className="text-sm">{formatPercent(item.confidence)} confidence</span>
                <span className="text-sm tabular">{formatCount(item.occurrences)} cells</span>
                <span className="ml-auto font-mono text-sm">{item.masked_sample}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Protection applied">
        <div className="rule relative overflow-x-auto rounded-md border-ink bg-surface">
          <table className="w-full min-w-[28rem] border-collapse text-left text-sm">
            <caption className="sr-only">Protection applied per column</caption>
            <thead className="bg-sunken">
              <tr>
                <th scope="col" className="px-3 py-2">
                  Column
                </th>
                <th scope="col" className="px-3 py-2">
                  Method
                </th>
                <th scope="col" className="px-3 py-2">
                  Notes
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {report.policy.map((item) => (
                <tr key={item.column}>
                  <th scope="row" className="px-3 py-2 font-mono font-semibold">
                    {item.column}
                  </th>
                  <td className="px-3 py-2">{METHOD_LABEL[item.method]}</td>
                  <td className="px-3 py-2">
                    <span className="flex flex-wrap gap-2">
                      {item.fell_back_to_redact && (
                        <Chip tone="warning">
                          Generalize was not available, so values were redacted
                        </Chip>
                      )}
                      {item.salted === true && <Chip tone="success">Salted</Chip>}
                      {item.salted === false && <Chip tone="warning">Unsalted</Chip>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Encryption">
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          <Fact label="Algorithm">{encryption.algorithm}</Fact>
          <Fact label="Compression">{encryption.compression}</Fact>
          <Fact label="Key expires">{formatDateTime(encryption.key_expires_at)}</Fact>
          <Fact label="File expires">{formatDateTime(encryption.file_expires_at)}</Fact>
        </dl>
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <p className="text-sm text-muted">SHA-256 of the encrypted file</p>
            <p className="font-mono text-sm break-all">{encryption.payload_sha256}</p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            icon={<Copy aria-hidden className="size-4" strokeWidth={1.75} />}
            onClick={() => {
              void copy(encryption.payload_sha256);
            }}
          >
            {copied ? 'Copied' : 'Copy hash'}
          </Button>
        </div>
        <p className="text-sm text-muted">
          {controls.formula_cells_neutralized === 0
            ? 'No spreadsheet formulas needed neutralizing.'
            : `${formatCount(controls.formula_cells_neutralized)} cells that start with = + - or @ were neutralized so spreadsheets do not run them.`}
        </p>
      </Section>
    </div>
  );
}
