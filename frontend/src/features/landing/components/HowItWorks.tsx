import { Gauge, Lock, ScanSearch, ShieldCheck } from 'lucide-react';

const STEPS = [
  {
    icon: ScanSearch,
    title: 'Detect',
    text: 'Finds names, emails, phone numbers, CNICs and more in every column.',
  },
  {
    icon: Gauge,
    title: 'Score',
    text: 'Rates how identifying the file is, from 0 to 100, before and after.',
  },
  {
    icon: ShieldCheck,
    title: 'Choose',
    text: 'Pick a cipher per column: Fernet, RSA, S-AES, Vigenère or Monoalphabetic.',
  },
  {
    icon: Lock,
    title: 'Encrypt',
    text: 'Writes the same file type back with only those columns encrypted. Your key file opens them again.',
  },
];

export function HowItWorks() {
  return (
    <section aria-labelledby="how-it-works" className="flex flex-col gap-6">
      <h2 id="how-it-works" className="text-3xl">
        How it works
      </h2>
      <ol className="grid grid-cols-1 gap-6 md:grid-cols-4">
        {STEPS.map(({ icon: Icon, title, text }, index) => (
          <li key={title} className="flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <span className="rule grid size-10 place-items-center rounded-md border-ink bg-brand font-mono text-lg font-extrabold text-on-brand">
                {index + 1}
              </span>
              <Icon aria-hidden className="size-6" strokeWidth={1.75} />
            </div>
            <h3 className="text-xl">{title}</h3>
            <p className="text-muted">{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
