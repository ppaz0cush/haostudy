import { useState } from 'react';
import { MIN_PASSWORD_LENGTH, setUpPassword } from '@/data';
import { Button } from '@/shared/ui/Button';
import { PasswordInput, UsernameForManagers } from './PasswordInput';
import { useSubmit } from './use-submit';

/** Only shown on a local server that has no password yet. */
export function SetUpForm({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const { submit, error, isBusy } = useSubmit(async () => {
    await setUpPassword(password);
    onDone();
  });
  return (
    <form onSubmit={submit}>
      <UsernameForManagers />
      <PasswordInput
        label="New password"
        autoComplete="new-password"
        autoFocus
        value={password}
        onValueChange={setPassword}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters. A short sentence is easy to remember and hard to guess. Nobody can send you a forgotten password, so save it in your password manager.`}
      />
      {error && (
        <p role="alert" className="mt-2 text-danger">
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="primary"
        size="lg"
        disabled={password.length < MIN_PASSWORD_LENGTH || isBusy}
        className="mt-4 w-full"
      >
        {isBusy ? 'One moment…' : 'Continue'}
      </Button>
    </form>
  );
}
