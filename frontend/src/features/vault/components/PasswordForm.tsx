import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';

import { usePasswordUnlock, useSetPassword } from '../hooks/useVault';

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 128;

export interface PasswordFormProps {
  mode: 'set' | 'unlock';
  onDone?: () => void;
  onCancel?: () => void;
}

export function PasswordForm({ mode, onDone, onCancel }: PasswordFormProps) {
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const save = useSetPassword();
  const unlock = usePasswordUnlock();
  const mutation = mode === 'set' ? save : unlock;
  const creating = mode === 'set';
  const tooShort = creating && password.length > 0 && password.length < MIN_PASSWORD;
  const mismatch = creating && repeat.length > 0 && repeat !== password;
  const ready = creating
    ? password.length >= MIN_PASSWORD && repeat === password
    : password.length > 0;

  return (
    <form
      className="flex max-w-sm flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        mutation.mutate(password, {
          onSuccess: () => {
            setPassword('');
            setRepeat('');
            onDone?.();
          },
        });
      }}
    >
      <TextField
        label={creating ? 'New password' : 'Password'}
        type="password"
        autoComplete={creating ? 'new-password' : 'current-password'}
        value={password}
        maxLength={MAX_PASSWORD}
        hint={creating ? '8 to 128 characters. Only a salted hash is stored.' : undefined}
        error={tooShort ? `Use at least ${String(MIN_PASSWORD)} characters.` : undefined}
        onChange={(event) => {
          mutation.reset();
          setPassword(event.target.value);
        }}
      />
      {creating && (
        <TextField
          label="Repeat password"
          type="password"
          autoComplete="new-password"
          value={repeat}
          maxLength={MAX_PASSWORD}
          error={mismatch ? 'The passwords do not match.' : undefined}
          onChange={(event) => {
            setRepeat(event.target.value);
          }}
        />
      )}
      {mutation.error && (
        <p role="alert" className="font-medium text-bad">
          {mutation.error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={!ready} loading={mutation.isPending}>
          {creating ? 'Save password' : 'Unlock'}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Back
          </Button>
        )}
      </div>
    </form>
  );
}
