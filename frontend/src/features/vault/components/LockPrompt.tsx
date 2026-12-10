import { Fingerprint, KeyRound, Smartphone } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';

import { lockSession, useAddDevice, useDeviceSupport, useVaultStatus } from '../hooks/useVault';
import { currentLock, localhostUrl } from '../model/device';
import { lockPromptSkipped, skipLockPrompt } from '../model/prompt';
import { PasswordForm } from './PasswordForm';

const ICON = 'size-5';

export interface LockPromptProps {
  pathname: string;
}

export function LockPrompt({ pathname }: LockPromptProps) {
  const status = useVaultStatus();
  const support = useDeviceSupport();
  const addDevice = useAddDevice();
  const client = useQueryClient();
  const [dismissed, setDismissed] = useState(lockPromptSkipped);
  const [shown, setShown] = useState(false);
  const [usePassword, setUsePassword] = useState(false);
  const lock = currentLock();
  const onLocalhost = localhostUrl(window.location);
  const webauthn = (support.data?.webauthn ?? false) && onLocalhost === null;
  const platform = webauthn && (support.data?.platform ?? false);
  const wanted = status.data?.configured === false && pathname !== '/history';
  if (!status.isFetching && shown !== wanted) setShown(wanted);
  const open = shown && !dismissed;

  const skip = () => {
    skipLockPrompt();
    setDismissed(true);
  };
  const finish = () => {
    setDismissed(true);
    lockSession(client);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) skip();
      }}
      title="Lock your key history"
      description={`Every key you create is kept in your key history so you can open your files again. Lock it with ${lock.how} so only you can use them.`}
      footer={
        <Button variant="ghost" disabled={addDevice.isPending} onClick={skip}>
          Skip for now
        </Button>
      }
    >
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
          mode="set"
          onDone={finish}
          onCancel={() => {
            setUsePassword(false);
          }}
        />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-3">
            <Button
              disabled={!platform || addDevice.isPending}
              loading={addDevice.isPending && addDevice.variables.platformOnly}
              icon={<Fingerprint aria-hidden className={ICON} strokeWidth={1.75} />}
              onClick={() => {
                addDevice.mutate({ platformOnly: true }, { onSuccess: finish });
              }}
            >
              Set up {lock.name}
            </Button>
            {webauthn && (
              <Button
                variant="secondary"
                disabled={addDevice.isPending}
                loading={addDevice.isPending && !addDevice.variables.platformOnly}
                icon={<Smartphone aria-hidden className={ICON} strokeWidth={1.75} />}
                onClick={() => {
                  addDevice.mutate({ platformOnly: false }, { onSuccess: finish });
                }}
              >
                Use a security key or phone
              </Button>
            )}
            <Button
              variant="secondary"
              disabled={addDevice.isPending}
              icon={<KeyRound aria-hidden className={ICON} strokeWidth={1.75} />}
              onClick={() => {
                addDevice.reset();
                setUsePassword(true);
              }}
            >
              Use a password
            </Button>
          </div>
          {support.isSuccess && !platform && onLocalhost === null && (
            <p className="text-sm text-muted">
              {webauthn
                ? 'No built-in lock was found on this device. Use a security key, your phone or a password.'
                : 'This browser cannot use device locks. Use a password instead.'}
            </p>
          )}
          {addDevice.error && (
            <p role="alert" className="font-medium text-bad">
              {addDevice.error.message}
            </p>
          )}
        </div>
      )}
      <p className="text-sm text-muted">
        If you skip, PrivacyGuard asks again the next time you open it. The history locks itself
        whenever you leave it.
      </p>
    </Dialog>
  );
}
