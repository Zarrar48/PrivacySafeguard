import { useEffect, useState } from 'react';

import { RedactionWipe } from '@/components/brand/RedactionBar';
import { Card } from '@/components/ui/Card';
import { useReducedMotion } from '@/hooks/useReducedMotion';

const ROWS = [
  { field: 'name', raw: 'Ahmad Ibrahim', protectedValue: 'USER_001' },
  { field: 'cnic', raw: '35202-1234567-1', protectedValue: '35202-*******-*' },
  { field: 'phone', raw: '+92 301 1234567', protectedValue: '+92 3** *******' },
  { field: 'email', raw: 'ahmad@example.com', protectedValue: 'd2877629…09e4e6' },
  { field: 'age', raw: '21', protectedValue: '18-25' },
  { field: 'salary', raw: '50000', protectedValue: '50k-75k' },
];
const CYCLE_MS = 5500;

export function HeroDemo() {
  const [cycle, setCycle] = useState(0);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) return undefined;
    const timer = window.setInterval(() => {
      setCycle((value) => value + 1);
    }, CYCLE_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [reduced]);

  return (
    <Card raised className="overflow-hidden">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">
          Example of one row before and after protection, using made-up data
        </caption>
        <thead>
          <tr className="bg-sunken text-sm">
            <th scope="col" className="px-4 py-2.5 font-semibold">
              Field
            </th>
            <th scope="col" className="px-4 py-2.5 font-semibold">
              Raw
            </th>
            <th scope="col" className="px-4 py-2.5 font-semibold">
              Protected
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line font-mono text-sm">
          {ROWS.map((row) => (
            <tr key={row.field}>
              <th scope="row" className="px-4 py-3 font-sans font-semibold">
                {row.field}
              </th>
              <td className="px-4 py-3 break-all">{row.raw}</td>
              <td className="px-4 py-3 font-semibold break-all">
                <RedactionWipe key={`${row.field}-${String(cycle)}`} value={row.protectedValue} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="rule border-x-0 border-b-0 border-line px-4 py-2.5 text-sm text-muted">
        Sample data. Every value here is made up.
      </p>
    </Card>
  );
}
