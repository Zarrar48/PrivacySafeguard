import { DecryptPanel } from '@/features/decrypt';

export default function DecryptPage() {
  return (
    <div className="flex animate-[rise-in_200ms_var(--ease-out)_both] flex-col gap-8">
      <header className="flex max-w-prose flex-col gap-2">
        <h1 className="text-4xl">Decrypt</h1>
        <p className="text-muted">
          Add a file that PrivacyGuard encrypted and its key, or use a saved key, to bring the
          original values back.
        </p>
      </header>
      <DecryptPanel />
    </div>
  );
}
