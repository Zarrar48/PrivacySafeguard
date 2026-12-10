import { motion } from 'motion/react';
import { Lock, LockOpen } from 'lucide-react';

import { cn } from '@/lib/cn';

export type LockState = 'idle' | 'ready' | 'working' | 'unlocked' | 'failed';

const STATE_CLASS: Record<LockState, string> = {
  idle: 'bg-surface text-muted',
  ready: 'bg-brand text-on-brand',
  working: 'bg-brand text-on-brand',
  unlocked: 'bg-ok text-page',
  failed: 'bg-bad text-on-brand animate-[lock-shake_0.4s_ease-in-out]',
};

const LABEL: Record<LockState, string> = {
  idle: 'Waiting for the file and the key',
  ready: 'Ready to decrypt',
  working: 'Decrypting',
  unlocked: 'Decrypted',
  failed: 'Decryption failed',
};

export function LockIndicator({ state, className }: { state: LockState; className?: string }) {
  const open = state === 'unlocked';
  return (
    <motion.div
      key={state}
      role="img"
      aria-label={LABEL[state]}
      initial={{ scale: state === 'ready' || state === 'unlocked' ? 0.85 : 1 }}
      animate={{ scale: 1 }}
      transition={{ duration: 0.32, ease: [0.34, 1.56, 0.64, 1] }}
      className={cn(
        'rule grid size-20 shrink-0 place-items-center rounded-lg border-ink shadow-raised',
        STATE_CLASS[state],
        className,
      )}
    >
      {open ? (
        <LockOpen aria-hidden className="size-9" strokeWidth={1.75} />
      ) : (
        <Lock aria-hidden className="size-9" strokeWidth={1.75} />
      )}
    </motion.div>
  );
}
