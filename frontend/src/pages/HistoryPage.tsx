import { HistoryPanel } from '@/features/history';
import { isHosted } from '@/lib/hosting';

export default function HistoryPage() {
  return (
    <div className="flex animate-[rise-in_200ms_var(--ease-out)_both] flex-col gap-8">
      <header className="flex max-w-prose flex-col gap-2">
        <h1 className="text-4xl">Key history</h1>
        <p className="text-muted">
          {isHosted()
            ? 'Every key you create is saved here, only in this browser, encrypted so that only your lock opens it. Another device or browser has its own history. It locks itself when you leave this page.'
            : 'Every key you create is saved here for good, wrapped with a master key on this computer. Unlock with your device lock to download a key again. It locks itself when you leave this page.'}
        </p>
      </header>
      <HistoryPanel />
    </div>
  );
}
