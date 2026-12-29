import { useEffect, useRef, useState } from 'react';
import {
  addressOf,
  isOnThisComputer,
  leadsHome,
  wayBack,
  type ConnectRequest,
  type Permission,
} from '@/contract';
import { connectAi } from '@/data';
import { PasswordInput, useSubmit, UsernameForManagers } from '@/features/account';
import { Button } from '@/shared/ui/Button';
import { RadioGroup } from '@/shared/ui/RadioGroup';
import { StartPanel } from '@/shared/ui/StartPanel';
import { useAttention } from './use-attention';

export type Decision = 'connected' | 'cancelled';

const CHOICES: readonly { value: Permission; label: string; hint: string }[] = [
  {
    value: 'read',
    label: 'Read only',
    hint: 'Sees everything, also settings, history and the trash. Changes nothing.',
  },
  {
    value: 'write',
    label: 'Read and write',
    hint: 'Also adds, changes and deletes. Only you can draw, delete for good, change the password and connect AIs.',
  },
];

interface ConnectFormProps {
  request: ConnectRequest;
  location: { search: string; origin: string };
  onDecision: (decision: Decision) => void;
}

export function ConnectForm({ request, location, onDecision }: ConnectFormProps) {
  const [permission, setPermission] = useState<Permission>('read');
  const [password, setPassword] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const hasAttention = useAttention();
  const { submit, error, isBusy } = useSubmit(async () => {
    const address = await connectAi(location.search, permission, password);
    onDecision('connected');
    // Without this page in its history, the browser cannot come back to it by mistake.
    window.location.replace(address);
  });
  useEffect(() => {
    if (error) input.current?.select();
  }, [error]);

  const address = addressOf(request);
  const cancel = () => {
    onDecision('cancelled');
    // Whether any other address belongs to the AI is only found out after the password.
    if (leadsHome(request)) {
      window.location.replace(wayBack(request, location.origin, { error: 'access_denied' }));
    }
  };

  return (
    <StartPanel
      title={`Connect ${address ?? 'a program on this computer'}`}
      description={
        <>
          <WhoAsks request={request} />
          <p className="mt-1.5 font-medium text-fg">
            Continue only if you have just started this yourself.
          </p>
        </>
      }
    >
      <form onSubmit={submit}>
        <RadioGroup
          label="What it may do"
          value={permission}
          onValueChange={setPermission}
          options={CHOICES.map(({ value, label, hint }) => ({
            value,
            label: (
              <>
                <span
                  aria-hidden
                  className="mt-0.75 size-3.5 shrink-0 rounded-full border border-line-strong group-data-checked:border-4 group-data-checked:border-accent"
                />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{label}</span>
                  <span className="block text-xs text-fg-muted">{hint}</span>
                </span>
              </>
            ),
          }))}
          className="mb-4 flex flex-col gap-1.5"
          optionClassName="group flex items-start gap-2.5 rounded-md border border-line px-3 py-2 text-left hover:bg-hover data-checked:border-accent data-checked:bg-accent-soft"
        />
        <UsernameForManagers />
        <PasswordInput
          ref={input}
          label="Your HaoStudy password"
          autoComplete="current-password"
          autoFocus
          value={password}
          onValueChange={setPassword}
        />
        {error && (
          <p role="alert" className="mt-2 wrap-anywhere text-danger">
            {error}
          </p>
        )}
        <div className="mt-4 flex gap-2">
          <Button size="lg" disabled={isBusy} onClick={cancel}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={!password || !hasAttention || isBusy}
            className="flex-1"
          >
            {isBusy ? 'Connecting…' : 'Connect'}
          </Button>
        </div>
      </form>
    </StartPanel>
  );
}

/** What can be said about who asks. What it says about itself comes second, because nobody has checked that. */
function WhoAsks({ request }: { request: ConnectRequest }) {
  const { client, redirectUri } = request;
  const name = client.kind === 'registered' && client.name;
  return (
    <>
      {client.kind === 'described' && (
        <p className="mb-1.5 line-clamp-3 text-xs wrap-anywhere">
          {client.id.slice('https://'.length)}
        </p>
      )}
      {name && (
        <p className="wrap-anywhere">
          It calls itself “<bdi>{name}</bdi>”.
        </p>
      )}
      {isOnThisComputer(redirectUri) ? (
        <p>HaoStudy cannot check which program on this computer is asking.</p>
      ) : (
        !leadsHome(request) && (
          <p className="wrap-anywhere">
            Afterwards, the browser goes to{' '}
            <strong className="text-fg">{new URL(redirectUri).host}</strong>.
          </p>
        )
      )}
    </>
  );
}
