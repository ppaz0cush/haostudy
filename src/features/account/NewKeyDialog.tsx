import { useEffect, useId, useRef, useState } from 'react';
import type { Permission } from '@/contract';
import { createAccessKey } from '@/data';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Input } from '@/shared/ui/Input';
import { CopyField } from './CopyField';
import { PasswordInput, UsernameForManagers } from './PasswordInput';
import { PermissionChoice } from './PermissionChoice';
import { useSubmit } from './use-submit';

interface NewKeyDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}

interface NewKey {
  value: string;
  permission: Permission;
}

/** Asks for a name, and then shows the key. The server only keeps a hash of it, so nobody can show it again. */
export function NewKeyDialog({ isOpen, onClose, onCreated }: NewKeyDialogProps) {
  const [key, setKey] = useState<NewKey | null>(null);
  const close = () => {
    setKey(null);
    onClose();
  };
  return (
    <Dialog
      open={isOpen}
      onOpenChange={close}
      title={key ? 'Copy the key now' : 'New key'}
      description={
        key
          ? `It is not shown again. Whoever has it can read ${key.permission === 'write' ? 'and change ' : ''}everything here, so keep it like a password.`
          : 'Name the program that will use it, so that you know later which key to delete. Your password shows that it is you.'
      }
    >
      {key ? (
        <div data-private className="flex flex-col gap-4 px-4 pt-1 pb-4">
          <CopyField label="Key" value={key.value} isMain />
          <Button onClick={close} className="self-end">
            Done
          </Button>
        </div>
      ) : (
        <NewKeyForm
          onCreated={(created) => {
            setKey(created);
            onCreated();
          }}
        />
      )}
    </Dialog>
  );
}

function NewKeyForm({ onCreated }: { onCreated: (key: NewKey) => void }) {
  const [name, setName] = useState('');
  const [permission, setPermission] = useState<Permission>('read');
  const [password, setPassword] = useState('');
  const passwordInput = useRef<HTMLInputElement>(null);
  const id = useId();
  const { submit, error, isBusy } = useSubmit(async () =>
    onCreated({ value: await createAccessKey(name, permission, password), permission }),
  );
  // Typing again replaces what was wrong.
  useEffect(() => {
    if (error) passwordInput.current?.select();
  }, [error]);

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 overflow-y-auto px-4 pt-1 pb-4">
      <div>
        <label htmlFor={id} className="font-medium">
          Name
        </label>
        <Input
          id={id}
          autoFocus
          value={name}
          maxLength={60}
          placeholder="For example Claude on my laptop"
          onChange={(event) => setName(event.target.value)}
          className="mt-1 h-8.5"
        />
      </div>
      <PermissionChoice value={permission} onValueChange={setPermission} />
      <UsernameForManagers />
      <PasswordInput
        ref={passwordInput}
        label="Your password"
        autoComplete="current-password"
        value={password}
        onValueChange={setPassword}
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
        disabled={!name.trim() || !password || isBusy}
        className="mt-1 w-full"
      >
        {isBusy ? 'One moment…' : 'Create key'}
      </Button>
    </form>
  );
}
