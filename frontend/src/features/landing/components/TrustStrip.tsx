import { CodeXml, HardDrive, IdCard, Lock } from 'lucide-react';

import { isHosted } from '@/lib/hosting';

const LOCAL = { icon: HardDrive, title: '100% local', text: 'Files never leave this computer.' };
const HOSTED = {
  icon: HardDrive,
  title: 'Nothing kept',
  text: 'Files are deleted from the server within two hours.',
};
const ITEMS = [
  { icon: Lock, title: 'Authenticated encryption', text: 'Fernet, with an integrity check.' },
  { icon: IdCard, title: 'CNIC and +92 aware', text: 'Built for Pakistani identifiers.' },
  { icon: CodeXml, title: 'Open source', text: 'Read it, run it, change it.' },
];

export function TrustStrip() {
  return (
    <section aria-label="Why you can trust it" className="flex flex-col gap-4">
      <ul className="rule grid grid-cols-1 gap-px overflow-hidden rounded-lg border-ink bg-ink sm:grid-cols-2 lg:grid-cols-4">
        {[isHosted() ? HOSTED : LOCAL, ...ITEMS].map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex items-start gap-3 bg-surface p-5">
            <Icon aria-hidden className="mt-0.5 size-6 shrink-0 text-brand" strokeWidth={1.75} />
            <div>
              <h3 className="text-base">{title}</h3>
              <p className="text-sm text-muted">{text}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted">Works with .csv, .xlsx and .xls files up to 200 MB.</p>
    </section>
  );
}
