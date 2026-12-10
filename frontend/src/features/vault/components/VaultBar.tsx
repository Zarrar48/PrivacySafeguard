import { Fingerprint, KeyRound, Lock, LockOpen } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { useCountdown } from '@/hooks/useCountdown';
import { formatClock } from '@/lib/format';
import type { VaultStatus } from '@/types/api';

import { useAddDevice, useDeviceSupport, useLock } from '../hooks/useVault';
import { currentLock, localhostUrl } from '../model/device';
import { useVaultSession } from '../model/session';
import { PasswordForm } from './PasswordForm';

const ICON = 'size-4';

export function VaultBar({ status }: { status: VaultStatus }) {
  const expiresAt = useVaultSession((state) => state.expiresAt);
  const clear = useVaultSession((state) => state.clear);
  const countdown = useCountdown(expiresAt);
  const lockNow = useLock();
  const addDevice = useAddDevice();
  const support = useDeviceSupport();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const lock = currentLock();
  const canAdd = (support.data?.platform ?? false) && localhostUrl(window.location) === null;

  useEffect(() => {
    if (countdown.expired) clear();
  }, [countdown.expired, clear]);

  return (
    <Card tone="sunken" className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <LockOpen aria-hidden className="size-5 shrink-0" strokeWidth={1.75} />
        <p className="mr-auto font-semibold">
          Unlocked. Locks again in{' '}
          <span className="font-mono tabular-nums">{formatClock(countdown.remainingMs)}</span> or
          when you leave this page.
        </p>
        {canAdd && (
          <Button
            variant="secondary"
            size="sm"
            loading={addDevice.isPending}
            icon={<Fingerprint aria-hidden className={ICON} strokeWidth={1.75} />}
            onClick={() => {
              addDevice.mutate({ platformOnly: true });
            }}
          >
            Add {lock.name}
          </Button>
        )}
        <Button
          variant="secondary"
          size="sm"
          icon={<KeyRound aria-hidden className={ICON} strokeWidth={1.75} />}
          onClick={() => {
            setPasswordOpen(true);
          }}
        >
          {status.password ? 'Change password' : 'Set password'}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          loading={lockNow.isPending}
          icon={<Lock aria-hidden className={ICON} strokeWidth={1.75} />}
          onClick={() => {
            lockNow.mutate();
          }}
        >
          Lock now
        </Button>
      </div>
      {addDevice.error && (
        <p role="alert" className="text-sm font-medium text-bad">
          {addDevice.error.message}
        </p>
      )}
      <Dialog
        open={passwordOpen}
        onOpenChange={setPasswordOpen}
        title={status.password ? 'Change password' : 'Set a password'}
        description="Use it on devices without a built-in lock. Your device lock keeps working."
      >
        <PasswordForm
          mode="set"
          onDone={() => {
            setPasswordOpen(false);
          }}
        />
      </Dialog>
    </Card>
  );
}
