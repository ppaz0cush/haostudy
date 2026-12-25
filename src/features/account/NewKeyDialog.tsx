import { Copy } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { createAccessKey } from '@/data';
import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { Input } from '@/shared/ui/Input';
import { useSubmit } from './use-submit';

interface NewKeyDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: () => void;
}

/** Asks for a name, and then shows the key. The server only keeps a hash of it, so nobody can show it again. */
export function NewKeyDialog({ isOpen, onClose, onCreated }: NewKeyDialogProps) {
  const [key, setKey] = useState<string | null>(null);
  const close = () => {
    setKey(null);
    onClose();
  };
  return (
    <Dialog
      open={isOpen}
      onOpenChange={close}
      title={key ? 'Copy the key now' : 'Create a key'}
      description={
        key
          ? 'It is not shown again. Whoever has it can read and change everything here, so keep it like a password.'
          : 'Name the program that will use it, so that you know later which key to take back.'
      }
    >
      {key ? (
        <NewKey value={key} onDone={close} />
      ) : (
        <NameForm
          onCreated={(created) => {
            setKey(created);
            onCreated();
          }}
        />
      )}
    </Dialog>
  );
}

function NameForm({ onCreated }: { onCreated: (key: string) => void }) {
  const [name, setName] = useState('');
  const id = useId();
  const { submit, error, isBusy } = useSubmit(async () => onCreated(await createAccessKey(name)));
  return (
    <form onSubmit={submit} className="px-4 pt-1 pb-4">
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
      {error && (
        <p role="alert" className="mt-2 text-danger">
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="primary"
        size="lg"
        disabled={!name.trim() || isBusy}
        className="mt-4 w-full"
      >
        {isBusy ? 'One moment…' : 'Create key'}
      </Button>
    </form>
  );
}

function NewKey({ value, onDone }: { value: string; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  const copy = async () => {
    // Without permission for the clipboard, the user can still copy what is selected.
    input.current?.select();
    try {
      await navigator.clipboard.writeText(value);
      setMessage('Copied.');
    } catch {
      setMessage(
        'This browser does not let the button copy. The key is selected, so press Ctrl+C.',
      );
    }
  };
  return (
    <div data-private className="px-4 pt-1 pb-4">
      <Input
        ref={input}
        readOnly
        aria-label="Key"
        value={value}
        spellCheck={false}
        onFocus={(event) => event.target.select()}
        className="h-8.5 font-mono text-xs"
      />
      <div className="mt-4 flex items-center justify-end gap-2">
        <p role="status" className="mr-auto text-fg-muted">
          {message}
        </p>
        <Button onClick={onDone}>Done</Button>
        <Button variant="primary" icon={Copy} autoFocus onClick={() => void copy()}>
          Copy key
        </Button>
      </div>
    </div>
  );
}
