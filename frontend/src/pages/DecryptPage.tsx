import { DecryptPanel } from '@/features/decrypt';

export default function DecryptPage() {
  return (
    <div className="flex flex-col gap-8">
      <header className="flex max-w-prose flex-col gap-2">
        <h1 className="text-4xl">Decrypt</h1>
        <p className="text-muted">
          Add the .pguard file and its key to open the protected dataset.
        </p>
      </header>
      <DecryptPanel />
    </div>
  );
}
