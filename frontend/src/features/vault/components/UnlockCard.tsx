import { Fingerprint, KeyRound, ShieldCheck, Smartphone } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { cn } from '@/lib/cn';
import { isHosted } from '@/lib/hosting';
import type { VaultStatus } from '@/types/api';

import { useAddDevice, useDeviceSupport, useDeviceUnlock } from '../hooks/useVault';
import { currentLock, localhostUrl } from '../model/device';
import { PasswordForm } from './PasswordForm';

const ICON = 'size-5';

export interface UnlockCardProps {
  status: VaultStatus;
  title?: string;
  compact?: boolean;
}

export function UnlockCard({
  status,
  title = 'Unlock your key history',
  compact = false,
}: UnlockCardProps) {
  const lock = currentLock();
  const support = useDeviceSupport();
  const addDevice = useAddDevice();
  const deviceUnlock = useDeviceUnlock();
  const [usePassword, setUsePassword] = useState(status.passkeys === 0 && status.password);
  const onLocalhost = localhostUrl(window.location);
  const webauthn = (support.data?.webauthn ?? false) && onLocalhost === null;
  const platform = webauthn && (support.data?.platform ?? false);
  const error = addDevice.error ?? deviceUnlock.error;
  const busy = addDevice.isPending || deviceUnlock.isPending;
  const Heading = compact ? 'h3' : 'h2';

  return (
    <Card raised={!compact} className={cn('flex flex-col gap-5', compact ? 'p-4' : 'p-6')}>
      <div className="flex items-start gap-3">
        <ShieldCheck aria-hidden className="mt-0.5 size-6 shrink-0" strokeWidth={1.75} />
        <div className="flex flex-col gap-1">
          <Heading className={compact ? 'text-base' : 'text-xl'}>{title}</Heading>
          <p className="max-w-prose text-sm text-muted">
            {status.configured
              ? status.passkeys === 0
                ? 'Enter your password to use your saved keys.'
                : `Confirm it is you with ${lock.how} to use your saved keys.`
              : `Saved keys open every file you encrypted, so PrivacyGuard asks for ${lock.how} first. Set it up once ${isHosted() ? 'in this browser' : 'on this computer'}.`}
          </p>
        </div>
      </div>

      {onLocalhost && (
        <p className="rule rounded-md border-caution p-3 text-sm">
          Device locks only work when the page address says localhost.{' '}
          <a className="font-semibold underline" href={onLocalhost}>
            Open this page on localhost
          </a>{' '}
          or use a password.
        </p>
      )}

      {usePassword ? (
        <PasswordForm
          mode={status.password ? 'unlock' : 'set'}
          onCancel={
            status.passkeys > 0 || !status.configured
              ? () => {
                  setUsePassword(false);
                }
              : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-3">
            {status.configured && status.passkeys > 0 && (
              <Button
                disabled={!webauthn || busy}
                loading={deviceUnlock.isPending}
                icon={<Fingerprint aria-hidden className={ICON} strokeWidth={1.75} />}
                onClick={() => {
                  addDevice.reset();
                  deviceUnlock.mutate();
                }}
              >
                Unlock with {lock.name}
              </Button>
            )}
            {!status.configured && (
              <Button
                disabled={!platform || busy}
                loading={addDevice.isPending && addDevice.variables.platformOnly}
                icon={<Fingerprint aria-hidden className={ICON} strokeWidth={1.75} />}
                onClick={() => {
                  deviceUnlock.reset();
                  addDevice.mutate({ platformOnly: true });
                }}
              >
                Set up {lock.name}
              </Button>
            )}
            {!status.configured && webauthn && (
              <Button
                variant="secondary"
                disabled={busy}
                loading={addDevice.isPending && !addDevice.variables.platformOnly}
                icon={<Smartphone aria-hidden className={ICON} strokeWidth={1.75} />}
                onClick={() => {
                  deviceUnlock.reset();
                  addDevice.mutate({ platformOnly: false });
                }}
              >
                Use a security key or phone
              </Button>
            )}
            {(status.password || !status.configured) && (
              <Button
                variant={status.configured ? 'secondary' : 'ghost'}
                disabled={busy}
                icon={<KeyRound aria-hidden className={ICON} strokeWidth={1.75} />}
                onClick={() => {
                  setUsePassword(true);
                }}
              >
                {status.configured ? 'Use password' : 'Use a password instead'}
              </Button>
            )}
          </div>
          {support.isSuccess && !platform && !status.configured && onLocalhost === null && (
            <p className="text-sm text-muted">
              {webauthn
                ? 'No built-in lock was found on this device. Use a security key, your phone or a password.'
                : 'This browser cannot use device locks. Use a password instead.'}
            </p>
          )}
        </div>
      )}

      {error && !usePassword && (
        <p role="alert" className="font-medium text-bad">
          {error.message}
        </p>
      )}
    </Card>
  );
}
