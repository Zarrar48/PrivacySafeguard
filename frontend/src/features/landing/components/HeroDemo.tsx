import { useEffect, useState } from 'react';

import { RedactionWipe } from '@/components/brand/RedactionBar';
import { Card } from '@/components/ui/Card';
import { useReducedMotion } from '@/hooks/useReducedMotion';

const ROWS = [
  { field: 'name', cipher: 'Vigenère', raw: 'Ahmad Ibrahim', protectedValue: 'mHa7L xPiPGeo' },
  {
    field: 'cnic',
    cipher: 'Fernet',
    raw: '35202-1234567-1',
    protectedValue: 'gAAAAABrGhKX…p2GA==',
  },
  { field: 'phone', cipher: 'S-AES', raw: '+92 301 1234567', protectedValue: '9934142f63…bf52' },
  {
    field: 'email',
    cipher: 'Monoalphabetic',
    raw: 'ahmad@example.com',
    protectedValue: 'GAzG7@0cGzLb0.2wz',
  },
  { field: 'age', cipher: 'RSA', raw: '21', protectedValue: 'kPg7cDCWtdWA…9ZKQ==' },
  { field: 'salary', cipher: 'Fernet', raw: '50000', protectedValue: 'gAAAAABrGhKX…S9dA==' },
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
          Example of one row before and after encryption, using made-up data
        </caption>
        <thead>
          <tr className="bg-sunken text-sm">
            <th scope="col" className="px-4 py-2.5 font-semibold max-sm:px-3">
              Field
            </th>
            <th scope="col" className="px-4 py-2.5 font-semibold max-sm:px-2">
              Raw
            </th>
            <th scope="col" className="px-4 py-2.5 font-semibold max-sm:px-2 max-sm:pr-3">
              Encrypted
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line font-mono text-sm">
          {ROWS.map((row) => (
            <tr key={row.field}>
              <th scope="row" className="px-4 py-3 font-sans max-sm:px-3">
                <span className="block font-semibold">{row.field}</span>
                <span className="block text-xs font-normal text-muted">{row.cipher}</span>
              </th>
              <td className="px-4 py-3 wrap-anywhere max-sm:px-2 max-sm:text-xs">{row.raw}</td>
              <td className="px-4 py-3 font-semibold wrap-anywhere max-sm:px-2 max-sm:pr-3 max-sm:text-xs">
                <RedactionWipe key={`${row.field}-${String(cycle)}`} value={row.protectedValue} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="rule border-x-0 border-b-0 border-line px-4 py-2.5 text-sm text-muted">
        Sample data. Every value here is made up, and every encrypted value opens again with its
        key.
      </p>
    </Card>
  );
}
