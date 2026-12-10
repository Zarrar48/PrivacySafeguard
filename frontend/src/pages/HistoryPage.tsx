import { HistoryPanel } from '@/features/history';

export default function HistoryPage() {
  return (
    <div className="flex animate-[rise-in_200ms_var(--ease-out)_both] flex-col gap-8">
      <header className="flex max-w-prose flex-col gap-2">
        <h1 className="text-4xl">Key history</h1>
        <p className="text-muted">
          Every key you create is saved here for good, wrapped with a master key on this computer.
          Unlock with your device lock to download a key again. It locks itself when you leave this
          page.
        </p>
      </header>
      <HistoryPanel />
    </div>
  );
}
