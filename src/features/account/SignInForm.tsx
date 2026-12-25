import { useEffect, useRef, useState } from 'react';
import { signIn } from '@/data';
import { Button } from '@/shared/ui/Button';
import { PasswordInput, UsernameForManagers } from './PasswordInput';
import { useSubmit } from './use-submit';

export function SignInForm({ onSignedIn }: { onSignedIn: () => void }) {
  const [password, setPassword] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const { submit, error, isBusy } = useSubmit(async () => {
    await signIn(password);
    onSignedIn();
  });
  // Typing again replaces what was wrong.
  useEffect(() => {
    if (error) input.current?.select();
  }, [error]);

  return (
    <form onSubmit={submit}>
      <UsernameForManagers />
      <PasswordInput
        ref={input}
        label="Password"
        autoComplete="current-password"
        autoFocus
        value={password}
        onValueChange={setPassword}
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
        disabled={!password || isBusy}
        className="mt-4 w-full"
      >
        {isBusy ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}
