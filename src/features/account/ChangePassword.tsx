import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { changePassword, MIN_PASSWORD_LENGTH } from '@/data';
import { routes } from '@/navigation';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { SettingRow } from '@/shared/ui/SettingRow';
import { toast } from '@/shared/ui/toast';
import { PasswordInput, UsernameForManagers } from './PasswordInput';
import { useSubmit } from './use-submit';

export function ChangePassword({ onChanged }: { onChanged: () => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const finish = () => {
    setIsOpen(false);
    toast({ title: 'Password changed', description: 'All other browsers were signed out.' });
    onChanged();
  };
  return (
    <SettingRow
      label="Change the password"
      description={
        <>
          This signs out all other browsers. AIs and keys stay connected. You find them under{' '}
          <Link to={routes.settings('ai')} className="text-accent hover:underline">
            AI access
          </Link>
          .
        </>
      }
    >
      <Button onClick={() => setIsOpen(true)}>Change password…</Button>
      <Dialog
        open={isOpen}
        onOpenChange={setIsOpen}
        title="Change the password"
        description="All other browsers are signed out and need the new one. What was not saved there yet is saved after signing in again."
      >
        <ChangePasswordForm onDone={finish} />
      </Dialog>
    </SettingRow>
  );
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const currentInput = useRef<HTMLInputElement>(null);
  const { submit, error, isBusy } = useSubmit(async () => {
    await changePassword(current, next);
    onDone();
  });
  // Typing again replaces what was wrong.
  useEffect(() => {
    if (error) currentInput.current?.select();
  }, [error]);

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 overflow-y-auto px-4 pt-1 pb-4">
      <UsernameForManagers />
      <PasswordInput
        ref={currentInput}
        label="Current password"
        autoComplete="current-password"
        autoFocus
        value={current}
        onValueChange={setCurrent}
      />
      <PasswordInput
        label="New password"
        autoComplete="new-password"
        value={next}
        onValueChange={setNext}
        hint={`At least ${MIN_PASSWORD_LENGTH} characters. A short sentence is easy to remember and hard to guess.`}
      />
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="primary"
        size="lg"
        disabled={!current || next.length < MIN_PASSWORD_LENGTH || isBusy}
        className="mt-1 w-full"
      >
        {isBusy ? 'One moment…' : 'Change password'}
      </Button>
    </form>
  );
}
