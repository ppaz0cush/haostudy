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
import {
  PasswordInput,
  PermissionChoice,
  useSubmit,
  UsernameForManagers,
} from '@/features/account';
import { Button } from '@/shared/ui/Button';
import { StartPanel } from '@/shared/ui/StartPanel';
import { useAttention } from './use-attention';

export type Decision = 'connected' | 'cancelled';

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
        <div className="mb-4">
          <PermissionChoice value={permission} onValueChange={setPermission} />
        </div>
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
