import { useState } from 'react';
import { addressOf, MCP_PATH, readConnectRequest } from '@/contract';
import { readAccount } from '@/data';
import { hrefOf, routes } from '@/navigation';
import { useDocumentTitle } from '@/shared/hooks/use-document-title';
import { useLoaded } from '@/shared/hooks/use-loaded';
import { StartPanel } from '@/shared/ui/StartPanel';
import { ConnectForm, type Decision } from './ConnectForm';

/** An AI has sent the user here, to ask whether it may use HaoStudy. */
export function ConnectPage() {
  useDocumentTitle('Connect an AI', 'HaoStudy');
  const [{ search, origin }] = useState(() => window.location);
  const [decision, setDecision] = useState<Decision | null>(null);
  const { value: account } = useLoaded(null, readAccount);

  if (!search) {
    return (
      <StartPanel
        title="Connect an AI"
        description="Start in the AI, in its settings for “connectors” or “MCP servers”, with this address. It opens this page then, and you decide what it may do."
      >
        <p className="mb-4 rounded-md bg-panel px-3 py-2 font-mono wrap-anywhere select-all">
          {origin + MCP_PATH}
        </p>
        <PageLink to={routes.settings('ai')}>Show what is connected</PageLink>
      </StartPanel>
    );
  }
  const request = readConnectRequest(search, origin);
  if ('problem' in request) {
    return (
      <StartPanel
        title="This AI cannot be connected like this"
        description={
          <>
            <p>{request.problem}</p>
            <p className="mt-3">
              Nothing was connected. You can close this window and start again in the AI.
            </p>
          </>
        }
      />
    );
  }
  if (decision) {
    const isConnected = decision === 'connected';
    return (
      <StartPanel
        title={isConnected ? 'Connected' : 'Nothing was connected'}
        description={
          isConnected
            ? `You are on your way back to ${addressOf(request) ?? 'the program'}. When nothing happens, you can close this window.`
            : 'You can close this window.'
        }
      />
    );
  }
  if (account?.password === null) {
    return (
      <StartPanel
        title="HaoStudy has no password yet"
        description="Without one, no AI can be connected. Choose it first, and start again in the AI then."
      >
        <PageLink to="/">Open HaoStudy</PageLink>
      </StartPanel>
    );
  }
  return <ConnectForm request={request} location={{ search, origin }} onDecision={setDecision} />;
}

/** Leaves this page completely, because the rest of the app is not there. */
const PageLink = ({ to, children }: { to: string; children: string }) => (
  <a href={hrefOf(to)} className="text-accent hover:underline">
    {children}
  </a>
);
